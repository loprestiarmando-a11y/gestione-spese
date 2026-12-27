/* ==========================================================
   SERVIZIO ESTRATTO CONTO - la banca contro l'app
   ----------------------------------------------------------
   Due compiti:

   1. LEGGERE il file della banca. Formati: CSV, Excel (.xlsx,
      e i finti .xls che in realtà sono pagine web) e PDF con
      testo. Tutto avviene sul dispositivo e il file NON viene
      salvato. Ogni banca fa a modo suo: cerchiamo la riga con i
      nomi delle colonne ("Data", "Importo", "Uscite"…) e da lì
      capiamo dove sta ogni cosa.

   2. CONFRONTARE: un movimento della banca corrisponde a uno
      dell'app se l'importo è identico e le date sono vicine (la
      banca registra i pagamenti con carta anche giorni dopo).

   Se la tua banca usa nomi di colonna diversi, aggiungili in
   COLONNE qui sotto.
   ========================================================== */

import { tipoDi } from '../dati-iniziali.js';
import { aggiungiMesi, giorniTra, oggi } from '../utils.js';

const COLONNE = {
  data: /\bdat[ae]\b/i,
  uscite: /uscit|addebit|\bdare\b|prelievi|debit|paid out/i,
  entrate: /entrat|accredit|\bavere\b|versament|credit|paid in/i,
  importo: /import|amount|\beuro\b/i,
  saldo: /saldo|balance/i,
  descrizione: /descri|causale|dettagl|operazion|payee|partner name|reference|esercente|merchant|beneficiar|controparte/i,
};
// Tra più colonne con una data preferiamo quella in cui hai pagato
const DATA_PREFERITA = /operaz|moviment|transa|started|^dat[ae]$/i;

// Quanti giorni la data della banca può differire da quella dell'app
const GIORNI_PRIMA = 4;
const GIORNI_DOPO = 8;

const INVESTIMENTO = 'Investimento';
const NON_SONO_SPESE = [
  [/savings plan|piano di accumulo|\bpac\b|(acquisto|sottoscrizione|compravendita) (titoli|fondi|etf|azioni)|buy trade/i, INVESTIMENTO],
  [/preliev|\batm\b|cash withdrawal/i, 'Prelievo di contanti'],
  [/giroconto|girofondo|ricarica (carta|conto|prepagata|postepay)|trasferimento tra conti/i, 'Spostamento tra conti tuoi'],
  [/(addebito|pagamento|saldo|estratto conto) (estratto conto )?carta di credito/i, 'Saldo della carta di credito'],
];


/* ---------- Importi e date come li scrivono le banche ---------- */

/** "-1.234,56", "1,234.56", "12,50-", "(12,50)", 12.5 → centesimi con segno, o null. */
export function importoBanca(valore) {
  if (typeof valore === 'number') return Math.round(valore * 100);
  let t = String(valore ?? '').replace(/€|eur(o)?|\s|'/gi, '').replace(/[−–]/g, '-');
  const negativo = /^-|-$|^\(.*\)$/.test(t);
  t = t.replace(/[-+()]/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const separatore = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  const decimali = separatore < 0 ? '' : t.slice(separatore + 1);
  const dueTipi = t.includes(',') && t.includes('.');
  // Un solo separatore con tre cifre dopo: sono le migliaia ("1.250")
  const conDecimali = separatore >= 0 && (dueTipi || decimali.length !== 3);
  const intero = (conDecimali ? t.slice(0, separatore) : t).replace(/[.,]/g, '');
  const n = Math.round(Number(`${intero || 0}.${conDecimali ? decimali : 0}`) * 100);
  if (!Number.isFinite(n)) return null;
  return negativo ? -n : n;
}

const MESI = ['gen|jan', 'feb', 'mar', 'apr', 'mag|may', 'giu|jun', 'lug|jul', 'ago|aug', 'set|sep', 'ott|oct', 'nov', 'dic|dec'];
const DATA_NUMERI = String.raw`\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})(?!\d)`;
const DATA_MESE = String.raw`\d{1,2} (?:${MESI.join('|')})[a-z]*\.? \d{4}`;
const DATA_CORTA = String.raw`\d{2}[/.]\d{2}(?![\d/.,])`;
const DATA_IN_TESTA = new RegExp(`^(?:${DATA_NUMERI}|${DATA_MESE}|${DATA_CORTA})`, 'i');

/**
 * Data in qualsiasi formato → "AAAA-MM-GG", o null.
 * @param {string} [ultima]  per le date senza anno: la data più recente del
 *   documento, che non possono superare
 */
export function dataBanca(valore, ultima) {
  if (typeof valore === 'number' || /^\d{5}(\.\d+)?$/.test(valore)) {
    // Excel conta i giorni dal 30 dicembre 1899
    const giorni = Math.floor(Number(valore));
    return giorni > 30000 && giorni < 70000
      ? new Date(Date.UTC(1899, 11, 30 + giorni)).toISOString().slice(0, 10) : null;
  }
  const t = String(valore ?? '').trim();
  let a; let m; let g; let r;
  if ((r = t.match(/^(\d{4})-(\d{2})-(\d{2})/))) [, a, m, g] = r;
  else if ((r = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/))) [, g, m, a] = r;
  else if ((r = t.match(new RegExp(`^(\\d{1,2}) (${MESI.join('|')})[a-z]*\\.? (\\d{4})`, 'i')))) {
    [, g, , a] = r;
    m = MESI.findIndex((n) => n.split('|').includes(r[2].toLowerCase())) + 1;
  } else if (ultima && (r = t.match(/^(\d{2})[/.](\d{2})/))) {
    [, g, m] = r;
    a = ultima.slice(0, 4);
    if (`${a}-${m}-${g}` > ultima) a = String(a - 1); // dicembre in un estratto di gennaio
  } else return null;
  if (String(a).length === 2) a = `20${a}`;
  const testo = `${a}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
  const d = new Date(`${testo}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(testo) ? testo : null;
}


/* ---------- Dalle righe ai movimenti ---------- */

/** importo con segno: negativo = uscita */
const movimento = (data, importo, descrizione) => ({
  data, importo, descrizione: descrizione.replace(/\s+/g, ' ').replace(/(^|\s)(€|eur)(?=\s*$)/i, '').trim(),
});

/**
 * Se nel file non c'è nessun segno meno (es. la carta di credito),
 * sono tutte uscite, tranne quelle che dicono di essere entrate.
 */
function sistemaSegni(movimenti) {
  if (movimenti.some((m) => m.importo < 0)) return movimenti;
  return movimenti.map((m) => ({
    ...m,
    importo: /stipendio|emolument|accredito|a vostro favore|a vs\.? favore|bonifico ricevuto|rimborso/i.test(m.descrizione) ? m.importo : -m.importo,
  }));
}

/**
 * Tabella (CSV o Excel) → movimenti. Una riga è un elenco di celle.
 * In "nonLette" finiscono le righe con una data ma senza un importo leggibile.
 */
export function movimentiDaTabella(righe, nonLette = []) {
  let migliori = [];
  righe.forEach((riga, inizio) => {
    const nomi = riga.map((c) => (typeof c === 'string' ? c.replace(/_/g, ' ').trim() : ''));
    const trova = (tipo, escludi = []) => nomi.map((n, i) => i)
      .filter((i) => nomi[i].length < 45 && COLONNE[tipo].test(nomi[i]) && !escludi.includes(i));
    const date = trova('data');
    if (!date.length) return;
    const saldi = trova('saldo', date);
    const uscite = trova('uscite', [...date, ...saldi]);
    const entrate = trova('entrate', [...date, ...saldi]);
    const importi = trova('importo', [...date, ...saldi, ...uscite, ...entrate]);
    const dueColonne = uscite.length && entrate.length;
    const importo = dueColonne ? null : importi[0] ?? uscite[0];
    if (!dueColonne && importo === undefined) return;

    const descrizioni = trova('descrizione', [...date, ...saldi, ...uscite, ...entrate, ...importi]);
    // La preferita per prima, le altre di riserva se la cella è vuota
    const ordineDate = [...date].sort((a, b) => DATA_PREFERITA.test(nomi[b]) - DATA_PREFERITA.test(nomi[a]));

    const trovati = [];
    const saltate = [];
    for (const celle of righe.slice(inizio + 1)) {
      const data = ordineDate.map((i) => dataBanca(celle[i])).find(Boolean);
      let valore;
      if (dueColonne) {
        const fuori = Math.abs(importoBanca(celle[uscite[0]]) || 0);
        const dentro = Math.abs(importoBanca(celle[entrate[0]]) || 0);
        valore = dentro - fuori;
      } else {
        valore = importoBanca(celle[importo]);
      }
      if (data && !valore && importoBanca(celle[importo ?? uscite[0]]) !== 0) saltate.push(celle.filter(Boolean).join(' '));
      if (!data || !valore) continue;
      const parti = [...new Set(descrizioni.map((i) => String(celle[i] ?? '').trim()).filter(Boolean))];
      // "Pagamento" + "Pagamento POS Coop" → basta il più completo
      const utili = parti.filter((p) => !parti.some((q) => q !== p && q.includes(p)));
      trovati.push(movimento(data, valore, utili.join(' · ')));
    }
    const risultato = dueColonne ? trovati : sistemaSegni(trovati);
    if (risultato.length > migliori.length) {
      migliori = risultato;
      nonLette.splice(0, nonLette.length, ...saltate);
    }
  });
  return migliori;
}

const IMPORTO_PDF = /(?<![\d.,/])[-−+]?\s?(?:\d{1,3}(?:[.']\d{3})+|\d+),\d{2}(?!\d)\s?[-−]?(?![\d%])/g;
const RIGA_DA_SALTARE = /^\W*(saldo|totale|totali|riporto|a riportare)\b|saldo (iniziale|finale|contabile|precedente|al)\b/i;

/** Vero se due righe sono vicine nella pagina (nelle prove la posizione manca). */
function vicine(sopra, sotto) {
  const a = Math.min(...sopra.map((p) => p.y));
  const b = Math.max(...sotto.map((p) => p.y));
  return Number.isNaN(a - b) || (a > b && a - b <= (sotto[0].alto || 8) * 1.6);
}

/**
 * Alcune banche (es. Trade Republic) vanno a capo dentro la data:
 *     15 gen
 *              BAR ROMA     9,99 €
 *     2026
 * Riuniamo tutto in una riga sola, colonna per colonna.
 */
function riunisciDate(righe) {
  const giornoMese = new RegExp(`^\\d{1,2} (?:${MESI.join('|')})[a-z]*\\.?$`, 'i');
  const unite = [];
  for (let n = 0; n < righe.length; n += 1) {
    const [prima] = righe[n];
    const fine = prima && giornoMese.test(prima.testo) ? [n + 1, n + 2, n + 3, n + 4].find((i) => (
      righe[i] && /^\d{4}$/.test(righe[i][0]?.testo) && Math.abs(righe[i][0].x - prima.x) < 3)) : undefined;
    if (fine === undefined) { unite.push(righe[n]); continue; }
    const altri = righe.slice(n, fine + 1).flatMap((r, i, tutte) => (i === 0 || i === tutte.length - 1 ? r.slice(1) : r))
      .sort((a, b) => (Math.abs(a.x - b.x) < 3 ? 0 : a.x - b.x));
    unite.push([{ ...prima, testo: `${prima.testo} ${righe[fine][0].testo}` }, ...altri]);
    n = fine;
  }
  return unite;
}

/**
 * Nelle righe alte la data può stare più in basso o più in alto
 * dell'importo: riuniamo la riga con la data a quella vicina con l'importo.
 */
function riunisciRighe(righe, testi) {
  const conData = testi.map((t) => DATA_IN_TESTA.test(t));
  const conImporto = testi.map((t) => new RegExp(IMPORTO_PDF.source).test(t) && !RIGA_DA_SALTARE.test(t));
  const usate = new Set();
  const libera = (n) => righe[n] && !conData[n] && conImporto[n] && !usate.has(n);
  const unite = righe.map((pezzi, n) => {
    if (!conData[n] || conImporto[n]) return pezzi;
    const vicina = [n - 1, n + 1, n + 2].find((i) => libera(i) && !(i === n + 2 && conData[n + 1])
      && vicine(righe[Math.min(i, n)], righe[Math.max(i, n)]));
    if (vicina === undefined) return pezzi;
    usate.add(vicina);
    return [...pezzi, ...righe[vicina]];
  });
  return unite.filter((_, n) => !usate.has(n));
}

// Una tabella con queste colonne elenca fondi o azioni, non movimenti del conto
const COLONNE_TITOLI = /\bunità|\bprezzo|\bisin\b|\bquantità|\bquote\b/i;

const testoRiga = (pezzi) => pezzi.map((p) => p.testo).join(' ').replace(/\s+/g, ' ').trim();

/**
 * Righe di un PDF → movimenti.
 * @param {{testo:string, x:number, fine:number}[][]} originali  ogni riga è un
 *   elenco di pezzi con la loro posizione orizzontale
 * @param {string[]} [nonLette]  si riempie con le righe non capite
 */
export function movimentiDaPdf(originali, nonLette = []) {
  const conDate = riunisciDate(originali);
  const righe = riunisciRighe(conDate, conDate.map(testoRiga));
  const testi = righe.map(testoRiga);
  const complete = testi.flatMap((t) => t.match(new RegExp(DATA_NUMERI, 'g')) || []).map((d) => dataBanca(d))
    .filter((d) => d && d <= aggiungiMesi(oggi(), 1)).sort();
  const ultima = complete.at(-1);

  let colonne = {};         // posizione di uscite, entrate, importo e saldo
  let dueColonne = false;
  let versoNoto = false;    // almeno una tabella distingue entrate e uscite
  let titoli = false;       // siamo in una tabella di fondi o azioni: non sono movimenti del conto
  let precedente = null;    // l'ultima riga del movimento corrente
  let corrente = null;
  let aggiunte = 0;         // righe di seguito alla descrizione
  const movimenti = [];

  righe.forEach((pezzi, n) => {
    const testo = testi[n];
    const inizio = testo.match(DATA_IN_TESTA);
    const data = inizio && dataBanca(inizio[0], ultima);

    if (!data) {
      // Riga con i nomi delle colonne (ricompare a ogni pagina)
      // I nomi possono essere su più righe ("IN" / "ENTRATA"): guardiamo anche accanto
      const trovate = {};
      const accanto = COLONNE.data.test(testo) ? [righe[n - 1], righe[n + 1]]
        .filter((r) => r && r.length <= 3 && !DATA_IN_TESTA.test(testoRiga(r)) && !new RegExp(IMPORTO_PDF.source).test(testoRiga(r))) : [];
      for (const p of [...pezzi, ...accanto.flat()]) {
        const tipo = ['saldo', 'uscite', 'entrate', 'importo'].find((t) => COLONNE[t].test(p.testo) && p.testo.length < 30);
        if (tipo && !trovate[tipo]) trovate[tipo] = (p.x + p.fine) / 2;
      }
      const conNomi = COLONNE.data.test(testo) && pezzi.length >= 3;
      if (conNomi && COLONNE_TITOLI.test(testo)) {
        titoli = true;
        corrente = null;
      } else if ((trovate.uscite && trovate.entrate) || (trovate.importo && COLONNE.data.test(testo))) {
        colonne = trovate;
        dueColonne = Boolean(trovate.uscite && trovate.entrate);
        titoli = false;
        corrente = null;
      } else if (RIGA_DA_SALTARE.test(testo)) {
        corrente = null;
      } else if (corrente && aggiunte < 3 && vicine(precedente, pezzi) && !new RegExp(IMPORTO_PDF.source).test(testo)) {
        corrente.descrizione += ` ${testo}`;
        aggiunte += 1;
        precedente = pezzi;
      }
      return;
    }

    corrente = null;
    if (titoli) return;
    let resto = testo.slice(inizio[0].length).trim();
    const valuta = resto.match(DATA_IN_TESTA); // spesso c'è una seconda data
    if (valuta && dataBanca(valuta[0], ultima)) resto = resto.slice(valuta[0].length).trim();
    if (RIGA_DA_SALTARE.test(resto)) return;

    // Tutti gli importi della riga, ognuno assegnato alla colonna più vicina
    const tutti = pezzi.flatMap((p) => [...p.testo.matchAll(IMPORTO_PDF)].map((r) => {
      const larghezza = (p.fine - p.x) / p.testo.length;
      const centro = p.x + larghezza * (r.index + r[0].length / 2);
      const [colonna] = Object.entries(colonne).sort((a, b) => Math.abs(a[1] - centro) - Math.abs(b[1] - centro))[0] || ['importo'];
      return { testo: r[0], valore: importoBanca(r[0]), colonna, centro };
    }));
    const importi = tutti.filter((i) => i.colonna !== 'saldo');
    if (!importi.length) {
      // Se è un movimento (non un "periodo dal… al…") va segnalato
      if (/[a-z]{3}/i.test(resto)) nonLette.push(testo);
      return;
    }
    // Gli importi scritti dentro la descrizione stanno più a sinistra. Senza nomi
    // di colonna l'ultimo potrebbe essere il saldo: allora prendiamo il primo
    const scelto = Object.keys(colonne).length ? importi.at(-1) : importi[0];
    if (!scelto.valore) return;

    const valore = dueColonne
      ? Math.abs(scelto.valore) * (scelto.colonna === 'entrate' ? 1 : -1)
      : scelto.valore;
    // Via dalla descrizione l'importo e il saldo, che stanno in fondo alla riga
    for (const { testo: t } of tutti.filter((i) => i === scelto || i.colonna === 'saldo' || !Object.keys(colonne).length).reverse()) {
      const dove = resto.lastIndexOf(t.trim());
      if (dove >= 0) resto = `${resto.slice(0, dove)} ${resto.slice(dove + t.trim().length).replace(/^\s*(€|eur\b)/i, '')}`;
    }
    corrente = movimento(data, valore, resto);
    aggiunte = 0;
    precedente = pezzi;
    versoNoto ||= dueColonne;
    movimenti.push(corrente);
  });
  return versoNoto ? movimenti : sistemaSegni(movimenti);
}


/* ---------- Lettura dei file ---------- */

/** CSV → righe di celle. Capisce da solo separatore e virgolette. */
export function righeDaCsv(testo) {
  const conta = (s) => testo.split(s).length;
  const separatore = [';', '\t', ','].find((s) => conta(s) > testo.split('\n').length) || ';';
  const righe = [[]];
  let cella = '';
  let traVirgolette = false;
  const chiudi = () => { righe.at(-1).push(cella.trim()); cella = ''; };
  for (let i = 0; i < testo.length; i += 1) {
    const c = testo[i];
    if (traVirgolette) {
      if (c !== '"') cella += c;
      else if (testo[i + 1] === '"') { cella += '"'; i += 1; } else traVirgolette = false;
    } else if (c === '"' && !cella.trim()) { traVirgolette = true; cella = ''; } else if (c === separatore) chiudi();
    else if (c === '\n') { chiudi(); righe.push([]); } else if (c !== '\r') cella += c;
  }
  chiudi();
  return righe;
}

/** Testo del file, anche se la banca usa la vecchia codifica di Windows. */
function decodifica(byte) {
  if (byte[0] === 0xff && byte[1] === 0xfe) return new TextDecoder('utf-16le').decode(byte);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(byte);
  } catch {
    return new TextDecoder('windows-1252').decode(byte);
  }
}

/**
 * Un .xlsx è uno zip di file XML. Restituisce una funzione che ne
 * estrae uno come documento (null se non c'è).
 */
function apriZip(byte) {
  const vista = new DataView(byte.buffer, byte.byteOffset, byte.byteLength);
  let fine = byte.length - 22;
  while (fine >= 0 && vista.getUint32(fine, true) !== 0x06054b50) fine -= 1;
  if (fine < 0) throw new Error('Il file Excel è danneggiato.');
  const voci = new Map();
  let p = vista.getUint32(fine + 16, true);
  for (let i = vista.getUint16(fine + 10, true); i > 0; i -= 1) {
    const lungo = vista.getUint16(p + 28, true);
    voci.set(new TextDecoder().decode(byte.subarray(p + 46, p + 46 + lungo)), {
      compresso: vista.getUint16(p + 10, true) === 8,
      dimensione: vista.getUint32(p + 20, true),
      inizio: vista.getUint32(p + 42, true),
    });
    p += 46 + lungo + vista.getUint16(p + 30, true) + vista.getUint16(p + 32, true);
  }
  const estrai = async (nome) => {
    const v = voci.get(nome);
    if (!v) return null;
    const dati = v.inizio + 30 + vista.getUint16(v.inizio + 26, true) + vista.getUint16(v.inizio + 28, true);
    const contenuto = new Blob([byte.subarray(dati, dati + v.dimensione)]);
    const testo = v.compresso
      ? await new Response(contenuto.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
      : await contenuto.text();
    return new DOMParser().parseFromString(testo, 'application/xml');
  };
  return { nomi: [...voci.keys()], estrai };
}

/** Excel → un elenco di righe per ogni foglio. */
async function fogliDaXlsx(byte) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Questo dispositivo non sa aprire i file Excel: scarica dalla banca il CSV o il PDF.');
  }
  const { nomi, estrai } = apriZip(byte);
  const tag = (nodo, nome) => [...nodo.getElementsByTagNameNS('*', nome)];
  const testoDi = (nodo) => tag(nodo, 't').map((t) => t.textContent).join('');
  const comuni = await estrai('xl/sharedStrings.xml');
  const stringhe = comuni ? tag(comuni, 'si').map(testoDi) : [];

  const fogli = [];
  for (const nome of nomi.filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n))) {
    const righe = tag(await estrai(nome), 'row').map((riga) => {
      const celle = [];
      for (const c of tag(riga, 'c')) {
        // "AB12" → colonna 27 (le celle vuote non sono scritte nel file)
        const lettere = (c.getAttribute('r') || '').replace(/\d/g, '');
        const i = lettere ? [...lettere].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : celle.length;
        const v = tag(c, 'v')[0]?.textContent ?? '';
        const tipo = c.getAttribute('t') || 'n';
        if (tipo === 's') celle[i] = stringhe[Number(v)] || '';
        else if (tipo === 'inlineStr') celle[i] = testoDi(c);
        else if (tipo === 'n') celle[i] = v === '' ? '' : Number(v);
        else celle[i] = v;
      }
      return Array.from(celle, (c) => c ?? '');
    });
    fogli.push(righe);
  }
  return fogli;
}

function fogliDaHtml(testo) {
  const pagina = new DOMParser().parseFromString(testo, 'text/html');
  return [...pagina.querySelectorAll('table')]
    .map((t) => [...t.rows].map((r) => [...r.cells].map((c) => c.textContent.trim())));
}

/** Pezzi di testo di un PDF, raccolti per riga con la loro posizione. */
async function righeDaPdf(file, avanzamento) {
  const { apriPdf } = await import('./lettura.js');
  let pdf;
  try {
    pdf = await apriPdf(file);
  } catch (errore) {
    throw errore.name === 'PasswordException'
      ? new Error('Il PDF è protetto da password: scarica dalla banca una versione senza password, oppure il CSV.') : errore;
  }
  const righe = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    avanzamento(`Lettura pagina ${n} di ${pdf.numPages}…`, Math.round((n / pdf.numPages) * 100));
    const { items } = await (await pdf.getPage(n)).getTextContent();
    const pezzi = items.filter((i) => i.str.trim())
      .map((i) => ({ testo: i.str.trim(), x: i.transform[4], fine: i.transform[4] + i.width, y: i.transform[5], alto: i.height || 8 }))
      .sort((a, b) => b.y - a.y);
    let riga = null;
    const diPagina = [];
    for (const p of pezzi) {
      if (!riga || riga.y - p.y > p.alto * 0.45) { riga = { y: p.y, pezzi: [] }; diPagina.push(riga); }
      riga.pezzi.push(p);
    }
    for (const r of diPagina) {
      // Riuniamo le parole vicine, così "Data valuta" resta un pezzo solo
      const uniti = [];
      for (const p of r.pezzi.sort((a, b) => a.x - b.x)) {
        const prima = uniti.at(-1);
        const spazio = prima ? p.x - prima.fine : Infinity;
        if (spazio < p.alto * 0.45) {
          prima.testo += (spazio > p.alto * 0.12 ? ' ' : '') + p.testo;
          prima.fine = p.fine;
        } else uniti.push({ ...p });
      }
      righe.push(uniti);
    }
  }
  if (!righe.length) throw new Error('Questo PDF è una scansione, senza testo da leggere. Scarica il documento dal sito della banca, meglio se in CSV o Excel.');
  return righe;
}

/**
 * Legge il file della banca.
 * @returns {Promise<{movimenti:{data:string, importo:number, descrizione:string}[], nonLette:string[]}>}
 *   importo in centesimi, negativo per le uscite; nonLette = righe con una
 *   data di cui non abbiamo trovato l'importo
 */
export async function leggiEstratto(file, avanzamento = () => {}) {
  const byte = new Uint8Array(await file.arrayBuffer());
  const firma = String.fromCharCode(...byte.subarray(0, 4));
  let movimenti;
  let nonLette = [];
  if (firma === '%PDF') {
    movimenti = movimentiDaPdf(await righeDaPdf(file, avanzamento), nonLette);
  } else if (firma === '\u00d0\u00cf\u0011\u00e0') {
    throw new Error('È un file Excel di vecchio tipo (.xls), o protetto da password. Aprilo e salvalo come .xlsx o CSV, oppure scarica il PDF.');
  } else {
    let fogli;
    if (firma.startsWith('PK')) {
      fogli = await fogliDaXlsx(byte);
    } else {
      const testo = decodifica(byte);
      fogli = /^\s*</.test(testo) && /<table/i.test(testo) ? fogliDaHtml(testo) : [righeDaCsv(testo.replace(/^\ufeff/, ''))];
    }
    movimenti = [];
    for (const righe of fogli) {
      const saltate = [];
      const trovati = movimentiDaTabella(righe, saltate);
      if (trovati.length > movimenti.length) { movimenti = trovati; nonLette = saltate; }
    }
  }
  if (!movimenti.length) {
    throw new Error('Non ho trovato movimenti in questo file. Prova un altro formato tra quelli della tua banca (CSV, Excel o PDF).');
  }
  return { movimenti: movimenti.sort((a, b) => (a.data < b.data ? 1 : -1)), nonLette };
}


/* ---------- Confronto ---------- */

const motivoDi = (b) => NON_SONO_SPESE.find(([regola]) => regola.test(b.descrizione))?.[1];

const eUscita = (movimentoApp) => tipoDi(movimentoApp) !== 'entrata'; // anche gli investimenti escono dal conto

/**
 * Coppie banca-app con lo stesso importo e date compatibili, ognuno
 * usato una volta sola: due caffè uguali in banca e uno solo nell'app
 * = uno manca. Per ogni movimento della banca si prova la data più
 * vicina; se è già presa, si prova a spostare l'altro.
 */
function abbina(banca, app) {
  const perImporto = new Map();
  for (const m of app) {
    const chiave = eUscita(m) ? -m.importo : m.importo;
    if (!perImporto.has(chiave)) perImporto.set(chiave, []);
    perImporto.get(chiave).push(m);
  }
  const candidati = new Map(banca.map((b) => [b, (perImporto.get(b.importo) || [])
    // L'acquisto di un fondo non può essere la pizza con lo stesso importo
    .filter((m) => motivoDi(b) !== INVESTIMENTO || tipoDi(m) === 'investimento')
    .map((m) => ({ m, giorni: giorniTra(m.data, b.data) })) // positivo = la banca è arrivata dopo
    .filter(({ giorni }) => giorni >= -GIORNI_PRIMA && giorni <= GIORNI_DOPO)
    .sort((x, y) => Math.abs(x.giorni) - Math.abs(y.giorni))]));

  const preso = new Map(); // movimento dell'app → movimento della banca
  const prova = (b, visti) => candidati.get(b).some(({ m }) => {
    if (visti.has(m)) return false;
    visti.add(m);
    if (preso.has(m) && !prova(preso.get(m), visti)) return false;
    preso.set(m, b);
    return true;
  });
  const distanza = (b) => Math.abs(candidati.get(b)[0]?.giorni ?? 99);
  for (const b of [...banca].sort((x, y) => distanza(x) - distanza(y))) prova(b, new Set());
  return preso;
}

/**
 * Cerca 2 o 3 voci (di "tante") che sommate danno esattamente "una":
 * due acquisti segnati nell'app come uno solo, o uno scontrino diviso
 * in due categorie. Chi paga lo fa in pochi giorni, quindi date vicine.
 */
function cercaSomma(obiettivo, tante) {
  for (let i = 0; i < tante.length; i += 1) {
    for (let j = i + 1; j < tante.length; j += 1) {
      const due = tante[i].importo + tante[j].importo;
      if (due === obiettivo) return [tante[i], tante[j]];
      for (let k = j + 1; k < tante.length && due < obiettivo; k += 1) {
        if (due + tante[k].importo === obiettivo) return [tante[i], tante[j], tante[k]];
      }
    }
  }
  return null;
}

/**
 * Confronta l'estratto con i movimenti dell'app.
 * @returns {{
 *   dal:string, al:string,
 *   trovati:{banca, app}[],
 *   sommati:{banca:Object[], app:Object[]}[],  una voce da una parte = 2 o 3 dall'altra
 *   simili:{banca, app}[],      stessi giorni, importo quasi uguale: forse un errore
 *   mancanti:Object[],          in banca ma non nell'app
 *   nonSpese:Object[],          prelievi, giroconti e investimenti, con il "motivo"
 *   investito:{banca:number, app:number},   totali del periodo
 *   soloApp:Object[]            nell'app ma non in banca (contanti esclusi)
 * }}
 */
export function confronta(estratto, movimentiApp) {
  // Alcune carte segnano le spese in positivo: teniamo il verso che torna di più
  let banca = estratto;
  let preso = abbina(banca, movimentiApp);
  const alContrario = estratto.map((b) => ({ ...b, importo: -b.importo }));
  const presoAlContrario = abbina(alContrario, movimentiApp);
  if (presoAlContrario.size > preso.size) {
    banca = alContrario;
    preso = presoAlContrario;
  }

  const date = banca.map((b) => b.data).sort();
  const dal = date[0];
  const al = date.at(-1);
  const usati = new Set(preso.values());
  const liberi = movimentiApp.filter((m) => !preso.has(m) && m.data >= dal && m.data <= al);

  const togli = (elenco, voci) => voci.forEach((v) => {
    if (elenco.includes(v)) elenco.splice(elenco.indexOf(v), 1);
  });
  const sommati = [];
  const resto = banca.filter((b) => !usati.has(b));
  const speseBanca = resto.filter((b) => b.importo < 0 && !motivoDi(b)).map((b) => ({ b, data: b.data, importo: -b.importo }));
  const entro = (a, b) => Math.abs(giorniTra(a, b)) <= 3;
  // Anche quelle di poco prima del periodo: la banca le registra dopo
  const sommabili = movimentiApp.filter((m) => !preso.has(m) && tipoDi(m) === 'spesa' && m.data <= al);
  for (const m of [...sommabili]) {
    const parti = cercaSomma(m.importo, speseBanca.filter((s) => entro(m.data, s.data)));
    if (!parti) continue;
    sommati.push({ banca: parti.map((s) => s.b), app: [m] });
    togli(speseBanca, parti);
    togli(resto, parti.map((s) => s.b));
    togli(liberi, [m]);
    togli(sommabili, [m]);
  }
  for (const s of [...speseBanca]) {
    const parti = cercaSomma(s.importo, sommabili.filter((m) => entro(m.data, s.data)));
    if (!parti) continue;
    sommati.push({ banca: [s.b], app: parti });
    togli(resto, [s.b]);
    togli(liberi, parti);
    togli(sommabili, parti);
  }

  const simili = [];
  const mancanti = [];
  const nonSpese = [];
  for (const b of resto) {
    const motivo = motivoDi(b);
    if (motivo) { nonSpese.push({ ...b, motivo }); continue; }
    const scarto = (m) => Math.abs(m.importo - Math.abs(b.importo));
    const app = liberi
      .filter((m) => eUscita(m) === b.importo < 0 && Math.abs(giorniTra(m.data, b.data)) <= 3
        && scarto(m) <= Math.max(100, Math.abs(b.importo) * 0.05))
      .sort((x, y) => scarto(x) - scarto(y))[0];
    if (app) {
      liberi.splice(liberi.indexOf(app), 1);
      simili.push({ banca: b, app });
    } else mancanti.push(b);
  }
  return {
    dal,
    al,
    trovati: [...preso].map(([app, b]) => ({ banca: b, app })).sort((x, y) => (x.banca.data < y.banca.data ? 1 : -1)),
    sommati,
    simili,
    mancanti,
    nonSpese,
    investito: {
      banca: banca.filter((b) => motivoDi(b) === INVESTIMENTO).reduce((t, b) => t - b.importo, 0),
      app: movimentiApp.filter((m) => tipoDi(m) === 'investimento' && m.data >= dal && m.data <= al).reduce((t, m) => t + m.importo, 0),
    },
    soloApp: liberi.filter((m) => m.metodo !== 'Contanti').sort((a, b) => (a.data < b.data ? 1 : -1)),
  };
}

/** Toglie dalla descrizione della banca la parte uguale per tutti. */
export function descrizioneBreve(testo) {
  const breve = testo
    .replace(/\(?\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b\)?/g, ' ')              // IBAN
    .replace(/\b[A-Z]{2}[A-Z0-9]{9}\d\b|,? *quantity: *[\d.,]*/g, ' ') // codice del fondo e quote
    .replace(/transazione con carta|commercio savings plan execution|savings plan execution|outgoing transfer for|incoming transfer from/gi, ' ')
    .replace(new RegExp(`${DATA_NUMERI}|\\b\\d{1,2}[:.]\\d{2}(?:[:.]\\d{2})?\\b`, 'g'), ' ')
    .replace(/\b(pagamento|acquisto|operazione|transazione|addebito|contactless|pos|internet|e-?commerce|visa|mastercard|debit|debito|sdd|sepa|core|presso|c\/o|carta|n\.|del|ore|eur|euro)(?=\s|$|[:.,*])/gi, ' ')
    .replace(/[*xX\d]{4,}/g, ' ')
    .replace(/[\s·:;,*€-]+/g, ' ')
    .trim();
  return (breve || testo).slice(0, 60).trim();
}

/**
 * Gli acquisti periodici di fondi trovati in banca, pronti per diventare
 * ricorrenze mensili. Un fondo comprato il 2 e il 16 dà due ricorrenze.
 * Salta quelli che hanno già una ricorrenza (stesso importo e giorno).
 * @param {Object} c              risultato di confronta()
 * @param {Object[]} ricorrenze   quelle attive di investimento già nell'app
 * @returns {{nome, importo, data, prossima, variabile}[]}
 *   prossima = la prima scadenza da registrare: la data della banca se il
 *   movimento manca nell'app, altrimenti il mese dopo.
 *   variabile = importo con i centesimi, che forse cambia ogni volta
 */
export function investimentiPeriodici(c, ricorrenze) {
  const vicini = (a, b) => Math.min(Math.abs(a - b), 31 - Math.abs(a - b)) <= 4; // il 31 è vicino all'1
  const libere = [...ricorrenze];
  const piani = [];
  const candidati = [
    ...c.nonSpese.map((b) => ({ b, registrato: false })),
    ...c.trovati.map(({ banca: b }) => ({ b, registrato: true })),
  ].filter(({ b }) => b.importo < 0 && motivoDi(b) === INVESTIMENTO)
    .sort((x, y) => (x.b.data < y.b.data ? 1 : -1)); // prima i più recenti
  for (const { b, registrato } of candidati) {
    const nome = descrizioneBreve(b.descrizione);
    const importo = -b.importo;
    const giorno = Number(b.data.slice(8, 10));
    // Lo stesso acquisto di un mese precedente: basta il più recente
    if (piani.some((p) => p.nome === nome && p.importo === importo && p.data.slice(0, 7) !== b.data.slice(0, 7)
      && vicini(p.giorno, giorno))) continue;
    const gia = libere.findIndex((r) => r.importo === importo
      && vicini(r.giorno || Number(r.prossimaScadenza.slice(8, 10)), giorno));
    const piano = {
      nome, importo, giorno, data: b.data, variabile: importo % 100 !== 0,
      prossima: registrato ? aggiungiMesi(b.data, 1) : b.data,
    };
    if (gia >= 0) libere.splice(gia, 1);
    piani.push({ ...piano, gia: gia >= 0 });
  }
  return piani.filter((p) => !p.gia).map(({ gia, ...p }) => p);
}
