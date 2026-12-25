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
