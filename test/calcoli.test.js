/* Prove automatiche dei calcoli. Si lanciano (serve Node.js 22 o più) con:
     node --test test/calcoli.test.js
   Non fanno parte dell'app: servono a chi la modifica. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  leggiImporto, formattaEuro, formattaEuroTondo, aggiungiMesi, nomeGiorno,
} from '../js/utils.js';
import {
  statoBudget, giorniRimasti, medieMensili, situazioneMese, cumulata, movimentiFrequenti, scostamenti,
} from '../js/servizi/budget.js';
import { analizzaTesto } from '../js/servizi/analisi-testo.js';
import { dopoIlPagamento, primaDelPagamento } from '../js/servizi/ricorrenze.js';
import { readdirSync, readFileSync } from 'node:fs';
import {
  importoBanca, dataBanca, righeDaCsv, movimentiDaTabella, movimentiDaPdf, confronta, descrizioneBreve, investimentiPeriodici,
} from '../js/servizi/estratto-conto.js';
import { CATEGORIE_INIZIALI } from '../js/dati-iniziali.js';

const spesa = (data, euro, categoriaId = 'altro', extra = {}) => (
  { data, importo: Math.round(euro * 100), categoriaId, ...extra });

test('importi scritti in vari modi', () => {
  for (const [testo, atteso] of [['12,50', 1250], ['12.50', 1250], ['1.234,56', 123456],
    ['1.250', 125000], ['1.234.567', 123456700], ['€ 8', 800], ['8,5', 850], ['0,1', 10],
    ['', null], ['abc', null], ['12,345', null], ['-5', null], ['1.23.4', null]]) {
    assert.equal(leggiImporto(testo), atteso, testo);
  }
});

test('importi mostrati con il punto delle migliaia', () => {
  assert.equal(formattaEuro(125049).replace(/\s/g, ' '), '1.250,49 €');
  assert.equal(formattaEuroTondo(125049).replace(/\s/g, ' '), '1.250 €');
});

test('mesi: il 31 non scivola', () => {
  assert.equal(aggiungiMesi('2027-01-31', 1, 31), '2027-02-28');
  assert.equal(aggiungiMesi('2027-02-28', 1, 31), '2027-03-31');
});

test('nomi dei giorni', () => {
  assert.equal(nomeGiorno('2026-12-25', '2026-12-25'), 'Oggi');
  assert.equal(nomeGiorno('2026-12-31', '2027-01-01'), 'Ieri');
});

test('stato del budget', () => {
  assert.equal(statoBudget(5000, 10000).livello, 'ok');
  assert.equal(statoBudget(8500, 10000).livello, 'attento');
  assert.equal(statoBudget(10000, 10000).livello, 'attento'); // esatto: non è oltre
  assert.equal(statoBudget(9000, 10000, 9800).livello, 'ok'); // la previsione ci sta dentro
  assert.equal(statoBudget(2000, 10000, 12000).livello, 'attento');
  assert.deepEqual(statoBudget(12000, 10000), { percentuale: 120, restano: -2000, livello: 'oltre' });
  assert.equal(giorniRimasti('2026-12-31'), 1);
  assert.equal(giorniRimasti('2026-12-01'), 31);
});

test('medie: solo mesi completi, mai prima della prima spesa', () => {
  const spese = [spesa('2026-10-05', 100), spesa('2026-11-05', 300), spesa('2026-12-05', 999)];
  const m = medieMensili(spese, '2026-12');
  assert.equal(m.mesi, 2);
  assert.equal(m.totale, 20000);
  assert.equal(medieMensili([], '2026-12').totale, 0);
});

const TRE_MESI = ['2026-09', '2026-10', '2026-11'];

test('previsione: il mutuo del giorno 1 non viene moltiplicato', () => {
  const spese = TRE_MESI.flatMap((m) => [spesa(`${m}-01`, 600), spesa(`${m}-20`, 150)]);
  assert.equal(situazioneMese([...spese, spesa('2026-12-01', 600)], [], '2026-12-10').previsione, 75000);
  // Il giorno 1, prima di registrarlo, il mutuo deve ancora arrivare
  assert.equal(situazioneMese(spese, [], '2026-12-01').previsione, 75000);
  assert.equal(situazioneMese([...spese, spesa('2026-12-01', 600)], [], '2026-12-01').previsione, 75000);
});

test('previsione: scadenze note e spese abituali si sommano', () => {
  const spese = TRE_MESI.map((m) => spesa(`${m}-15`, 300, 'spesa'));
  spese.push(spesa('2026-12-02', 680, 'altro'));
  const scadenze = [
    { id: 1, nome: 'Assicurazione', importo: 45000, prossimaScadenza: '2026-12-20', frequenza: 12, giorno: 20, categoriaId: 'auto' },
    { id: 2, nome: 'Bollo', importo: 90000, prossimaScadenza: '2027-01-05', frequenza: 12, giorno: 5, categoriaId: 'auto' },
  ];
  assert.deepEqual(situazioneMese(spese, scadenze, '2026-12-06'), { speso: 68000, impegnato: 45000, previsione: 143000 });
});

test('previsione: la stessa bolletta non si conta due volte', () => {
  const luce = { categoriaId: 'bollette', sottocategoriaId: 'luce' };
  const spese = TRE_MESI.map((m) => spesa(`${m}-20`, 80, 'bollette', luce));
  const scadenze = [{ id: 1, nome: 'Luce', importo: 9000, prossimaScadenza: '2026-12-20', frequenza: 1, giorno: 20, ...luce }];
  assert.equal(situazioneMese(spese, scadenze, '2026-12-06').previsione, 9000);
  // Pagata in anticipo: quella abituale del 20 non deve più arrivare
  const conId = spese.map((s) => ({ ...s, ricorrenzaId: 1 }));
  conId.push(spesa('2026-12-05', 90, 'bollette', { ...luce, ricorrenzaId: 1 }));
  assert.equal(situazioneMese(conId, [], '2026-12-06').previsione, 9000);
});

test('i movimenti futuri sono impegnati, non spesi', () => {
  const s = situazioneMese([spesa('2026-12-03', 100), spesa('2026-12-28', 900)], [], '2026-12-10');
  assert.deepEqual(s, { speso: 10000, impegnato: 90000, previsione: null });
});

test('previsione: un primo mese a metà non fa storico', () => {
  assert.equal(situazioneMese([spesa('2026-11-28', 70), spesa('2026-12-01', 5)], [], '2026-12-05').previsione, null);
});

test('eliminare un pagamento riporta indietro la scadenza', () => {
  const r = { prossimaScadenza: '2027-01-31', frequenza: 1, giorno: 31, attiva: true, fine: '2027-02-10' };
  const dopo = dopoIlPagamento(r);
  assert.equal(dopo.prossimaScadenza, '2027-02-28');
  assert.equal(dopo.attiva, false);
  assert.deepEqual(primaDelPagamento(dopo, '2027-01-31'), r);
  assert.equal(primaDelPagamento({ ...dopo, prossimaScadenza: '2027-03-31' }, '2027-01-31'), null);
});

test('tutti i file dell\'app sono nell\'elenco di sw.js', () => {
  const elenco = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const file = ['js', 'css'].flatMap((c) => readdirSync(new URL(`../${c}`, import.meta.url), { recursive: true })
    .filter((f) => /\.(js|css)$/.test(f)).map((f) => `./${c}/${f.replaceAll('\\', '/')}`));
  assert.deepEqual(file.filter((f) => !elenco.includes(`'${f}'`)), []);
});

test('spesa cumulata, vuota dopo oggi', () => {
  assert.deepEqual(cumulata([spesa('2026-12-01', 1), spesa('2026-12-03', 2)], '2026-12', 5, 4), [100, 100, 300, 300, null]);
});

test('movimenti frequenti: prende l\'ultimo, ignora i mensili', () => {
  const spese = [20, 13, 6, 27, 1].map((g, id) => spesa(`2026-12-${String(g).padStart(2, '0')}`, g, 'spesa', { id, descrizione: 'Mercato' }));
  spese.push(...['10', '11', '12'].map((m) => spesa(`2026-${m}-01`, 600, 'casa', { descrizione: 'Mutuo' })));
  const f = movimentiFrequenti(spese, '2026-12-28');
  assert.equal(f.length, 1);
  assert.equal(f[0].data, '2026-12-27');
});

test('scostamenti: solo quelli importanti', () => {
  const spese = ['09', '10', '11'].flatMap((m) => [spesa(`2026-${m}-02`, 100, 'auto'), spesa(`2026-${m}-02`, 50, 'spesa')]);
  spese.push(spesa('2026-12-02', 180, 'auto'), spesa('2026-12-02', 55, 'spesa'));
  assert.deepEqual(scostamenti(spese, '2026-12'), [{ categoriaId: 'auto', media: 10000, differenza: 8000 }]);
});

test('lettura di una bolletta', () => {
  const r = analizzaTesto('Enel Energia\nTotale da pagare € 87,40\nScadenza 15/01/2027\nPeriodo dal 01/11/2026 al 31/12/2026\nkWh 210', { categorie: CATEGORIE_INIZIALI });
  assert.equal(r.importo, 8740);
  assert.equal(r.data, '2027-01-15');
  assert.equal(r.fornitore, 'Enel');
  assert.equal(r.sottocategoriaId, 'luce');
  assert.equal(r.periodoDal, '2026-11-01');
});

test('banca: importi e date in vari formati', () => {
  for (const [t, n] of [['-1.234,56', -123456], ['1,234.56', 123456], ['12,50-', -1250], ['(3,00)', -300], ['+ 8,5 €', 850],
    ['1.250', 125000], ['-12.5', -1250], [-12.1, -1210], ['', null], ['abc', null], ['EUR 7,00', 700]]) assert.equal(importoBanca(t), n, t);
  for (const [t, d] of [['05/12/2026', '2026-12-05'], ['5.12.26', '2026-12-05'], ['2026-12-05 10:22:01', '2026-12-05'],
    ['5 dic 2026', '2026-12-05'], [46361, '2026-12-05'], ['31/02/2026', null], ['ciao', null]]) assert.equal(dataBanca(t), d, t);
  assert.equal(dataBanca('28/12', '2027-01-15'), '2026-12-28');
});

test('banca: CSV con colonne diverse', () => {
  const leggi = (t) => movimentiDaTabella(righeDaCsv(t)).map((m) => [m.data, m.importo, m.descrizione]);
  assert.deepEqual(leggi('Conto;123\nPeriodo;01/12/2026\n\nData Registrazione;Data valuta;Descrizione;Importo (EUR)\n05/12/2026;03/12/2026;"POS ""COOP""; Roma";-1.012,50\n10/12/2026;10/12/2026;Stipendio;1.950,00\n'),
    [['2026-12-05', -101250, 'POS "COOP"; Roma'], ['2026-12-10', 195000, 'Stipendio']]);
  assert.deepEqual(leggi('Data Contabile,Data Valuta,Addebiti (euro),Accrediti (euro),Saldo,Descrizione operazioni\n05/12/26,05/12/26,"12,30",,"900,00",Bar\n06/12/26,06/12/26,,"50,00","950,00",Rimborso'),
    [['2026-12-05', -1230, 'Bar'], ['2026-12-06', 5000, 'Rimborso']]);
  assert.deepEqual(leggi('Type,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,2026-12-01 10:00:00,2026-12-03 09:00:00,Netflix,-12.99,0.00,EUR,COMPLETED,87.01'),
    [['2026-12-01', -1299, 'Netflix']]);
  // Carta di credito: tutto positivo = spese
  assert.deepEqual(leggi('Data;Esercente;Importo\n05/12/2026;Zara;49,90'), [['2026-12-05', -4990, 'Zara']]);
});

test('banca: righe di un PDF', () => {
  const r = (...p) => p.map(([testo, x, fine]) => ({ testo, x, fine }));
  const m = movimentiDaPdf([
    r(['Estratto conto al 31/12/2026', 10, 200]),
    r(['Data', 10, 30], ['Valuta', 70, 95], ['Descrizione', 130, 180], ['Addebiti', 330, 370], ['Accrediti', 430, 475], ['Saldo', 530, 555]),
    r(['01/12/2026', 10, 60], ['SALDO INIZIALE', 130, 200], ['1.000,00', 520, 560]),
    r(['05/12', 10, 35], ['07/12', 70, 95], ['PAGAMENTO POS 12,00 ESSELUNGA', 130, 300], ['84,37', 345, 370], ['915,63', 525, 560]),
    r(['CARTA *1234 MILANO', 130, 250]),
    r(['10/12', 10, 35], ['10/12', 70, 95], ['STIPENDIO', 130, 180], ['1.950,00', 435, 475]),
    r(['Totale', 10, 50], ['84,37', 345, 370]),
  ]);
  assert.deepEqual(m.map((x) => [x.data, x.importo]), [['2026-12-05', -8437], ['2026-12-10', 195000]]);
  assert.match(m[0].descrizione, /ESSELUNGA CARTA \*1234 MILANO/);
});

test('banca: PDF con importo un rigo sopra o sotto la data, e righe non lette', () => {
  const r = (testo) => [{ testo, x: 10, fine: 300 }];
  const nonLette = [];
  const sopra = movimentiDaPdf([r('Lista movimenti'), r('BAR ROMA -5,00'), r('01/12/2026'), r('01/12/2026 PANE -2,00 €'), r('NEGOZIO -7,00'), r('02/12/2026'), r('03/12/2026 SENZA IMPORTO')], nonLette);
  assert.deepEqual(sopra.map((m) => [m.data, m.importo, m.descrizione]), [['2026-12-01', -500, 'BAR ROMA'], ['2026-12-01', -200, 'PANE'], ['2026-12-02', -700, 'NEGOZIO']]);
  assert.deepEqual(nonLette, ['03/12/2026 SENZA IMPORTO']);
  const sotto = movimentiDaPdf([r('01/12/2026 BAR'), r('ROMA'), r('-5,00'), r('02/12/2026 PANE'), r('-2,00')]);
  assert.deepEqual(sotto.map((m) => m.importo), [-500, -200]);
});

test('banca: confronto', () => {
  const b = (data, euro, descrizione = 'X') => ({ data, importo: Math.round(euro * 100), descrizione });
  const app = [
    spesa('2026-12-01', 20), spesa('2026-12-03', 5), spesa('2026-12-10', 48.7),
    spesa('2026-12-12', 9), spesa('2026-12-13', 7, 'altro', { metodo: 'Contanti' }), spesa('2026-12-05', 1950, 'stipendio', { tipo: 'entrata' }),
  ];
  const c = confronta([b('2026-12-04', -20), b('2026-12-03', -5), b('2026-12-04', -5), b('2026-12-10', -47.8), b('2026-12-05', 1950),
    b('2026-12-06', -100, 'PRELIEVO ATM'), b('2026-12-20', -9), b('2026-12-21', -9)], app);
  assert.equal(c.trovati.length, 4);
  assert.deepEqual(c.mancanti.map((x) => [x.data, x.importo]), [['2026-12-04', -500], ['2026-12-21', -900]]);
  assert.equal(c.simili[0].app.importo, 4870);
  assert.equal(c.nonSpese[0].motivo, 'Prelievo di contanti');
  assert.equal(c.soloApp.length, 0); // i contanti non contano
  // Due spese uguali vicine: si abbinano entrambe, non solo la più vicina
  assert.equal(confronta([b('2026-12-10', -5), b('2026-12-16', -5)], [spesa('2026-12-09', 5), spesa('2026-12-01', 5)]).trovati.length, 1);
  assert.equal(confronta([b('2026-12-10', -5), b('2026-12-16', -5)], [spesa('2026-12-09', 5), spesa('2026-12-14', 5)]).trovati.length, 2);
  // Carta che segna le spese in positivo e i rimborsi in negativo
  assert.equal(confronta([b('2026-12-01', 20), b('2026-12-03', 5), b('2026-12-07', -3)], app).trovati.length, 2);
});

test('banca: descrizione accorciata', () => {
  assert.equal(descrizioneBreve('PAGAMENTO POS CARTA *1234 DEL 05/12/2026 ORE 10:22 BAR ROMA'), 'BAR ROMA');
});

test('banca: PDF con date su più righe e tabella dei fondi (tipo Trade Republic)', () => {
  let y = 700;
  const riga = (scarto, ...p) => { y -= scarto; return p.map(([testo, x, fine]) => ({ testo, x, fine, y, alto: 7 })); };
  const m = movimentiDaPdf([
    riga(0, ['IN', 422, 427]),
    riga(3, ['DATA', 74, 89], ['TIPO', 99, 112], ['DESCRIZIONE', 146, 181], ['IN USCITA', 448, 474], ['SALDO', 501, 519]),
    riga(3, ['ENTRATA', 422, 448]),
    riga(16, ['01 dic', 74, 95]),
    riga(4, ['Interessi', 99, 128], ['Interest payment', 146, 202], ['37,00 €', 422, 447], ['1.037,00 €', 479, 519]),
    riga(4, ['2026', 74, 92]),
    riga(24, ['02 dic', 74, 95], ['Transazione', 99, 139]),
    riga(4, ['BAR ROMA', 146, 191], ['7,00 € 1.030,00 €', 448, 519]),
    riga(4, ['2026', 74, 92], ['con carta', 99, 130]),
    riga(24, ['02 dic', 74, 95], ['Savings plan execution IE00B4L5Y983 Fondo Mondo', 146, 405]),
    riga(4, ['Commercio', 99, 137], ['40,00 €', 448, 473], ['990,00 €', 479, 519]),
    riga(4, ['2026', 74, 92], ['UCITS ETF, quantity: 0.306634', 146, 281]),
    riga(70, ['Banca Prova, Sede centrale', 73, 189]),
    riga(40, ['DATA', 74, 89], ['TIPO', 140, 152], ['FONDI', 183, 271], ['UNITÀ', 352, 368], ['PREZZO UNITARIO', 392, 439], ['IMPORTO', 494, 518]),
    riga(16, ['03 dic 2026', 74, 113], ['Vendita', 140, 165], ['47,00', 352, 371], ['1,00 €', 392, 413], ['47,00 €', 493, 518]),
  ]);
  assert.deepEqual(m.map((x) => [x.data, x.importo, descrizioneBreve(x.descrizione)]), [
    ['2026-12-01', 3700, 'Interessi Interest payment'], ['2026-12-02', -700, 'BAR ROMA'], ['2026-12-02', -4000, 'Fondo Mondo UCITS ETF']]);
  // Il fondo da 40 € non è la cena da 40 €
  const c = confronta(m, [spesa('2026-12-02', 40), spesa('2026-12-02', 7)]);
  assert.equal(c.trovati.length, 1);
  assert.equal(c.nonSpese[0].motivo, 'Investimento');
  assert.equal(c.investito.banca, 4000);
});

test('banca: più voci che insieme fanno un movimento', () => {
  const b = (data, euro) => ({ data, importo: -Math.round(euro * 100), descrizione: 'X' });
  const c = confronta([b('2026-12-04', 12.5), b('2026-12-04', 8), b('2026-12-10', 30), b('2026-12-20', 99)],
    [spesa('2026-12-03', 20.5), spesa('2026-12-10', 21), spesa('2026-12-10', 9), spesa('2026-12-15', 1)]);
  assert.deepEqual(c.sommati.map((s) => [s.banca.length, s.app.length]), [[2, 1], [1, 2]]);
  assert.equal(c.mancanti.length, 1);
  assert.equal(c.soloApp.length, 1);
});

test('banca: descrizione senza IBAN', () => {
  assert.equal(descrizioneBreve('Bonifico Outgoing transfer for Mario Rossi (IT60X0542811101000000123456)'), 'Bonifico Mario Rossi');
});

test('banca: investimenti periodici da rendere ricorrenti', () => {
  const b = (data, euro, nome) => ({ data, importo: -Math.round(euro * 100), descrizione: `Savings plan execution ${nome}` });
  const c = confronta([b('2026-11-02', 30, 'Mondo'), b('2026-12-02', 30, 'Mondo'), b('2026-12-16', 30, 'Mondo'),
    b('2026-12-02', 25, 'Oro'), b('2026-12-02', 6.31, 'Resto'), b('2026-12-03', 50, 'Europa'),
    { data: '2026-12-04', importo: -900, descrizione: 'BAR' }],
  [spesa('2026-12-03', 50, 'investimenti', { tipo: 'investimento' })]);
  const piani = investimentiPeriodici(c, [{ importo: 2500, giorno: 1, prossimaScadenza: '2027-01-01' }]);
  assert.deepEqual(piani.map((p) => [p.nome, p.importo, p.prossima, p.variabile]).sort(), [
    ['Europa', 5000, '2027-01-03', false], ['Mondo', 3000, '2026-12-02', false],
    ['Mondo', 3000, '2026-12-16', false], ['Resto', 631, '2026-12-02', true]]);
});
