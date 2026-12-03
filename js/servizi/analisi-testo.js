/* ==========================================================
   ANALISI DEL TESTO - trova i dati in scontrini e bollette
   ----------------------------------------------------------
   Riceve il testo letto da un PDF o da una foto (OCR) e cerca:
   - l'IMPORTO   (vicino a parole come "TOTALE", "DA PAGARE")
   - la DATA     (gg/mm/aaaa, gg-mm-aa, "12 gennaio 2026"...)
   - il PERIODO  ("dal 01/10/2026 al 30/11/2026")
   - il FORNITORE (da un elenco di nomi noti o dalle spese passate)
   - la CATEGORIA (dal fornitore o da parole chiave)

   Sono "regole" scritte a mano, non intelligenza artificiale:
   funzionano bene con i documenti più comuni ma possono
   sbagliare. Per questo l'app ti fa SEMPRE controllare.

   Per migliorare il riconoscimento di un tuo fornitore,
   aggiungilo a FORNITORI_NOTI qui sotto.
   ========================================================== */

import { dataInTesto } from '../utils.js';

/**
 * Fornitori noti: nome mostrato, espressione per riconoscerlo
 * nel testo, categoria e sottocategoria proposte.
 * "\b" = inizio/fine parola (evita di trovare "ENI" dentro "SERENI").
 */
const FORNITORI_NOTI = [
  // Energia (la sottocategoria luce/acqua viene poi corretta dalle parole chiave)
  ['Enel', /\benel\b|servizio elettrico nazionale/i, 'bollette', 'luce'],
  ['A2A', /\ba2a\b/i, 'bollette', 'luce'],
  ['Edison', /\bedison\b/i, 'bollette', 'luce'],
  ['Sorgenia', /\bsorgenia\b/i, 'bollette', 'luce'],
  ['Hera', /\bhera\b/i, 'bollette', 'luce'],
  ['Iren', /\biren\b/i, 'bollette', 'luce'],
  ['Acea', /\bacea\b/i, 'bollette', 'acqua'],
  ['Eni Plenitude', /plenitude/i, 'bollette', 'luce'],
  ['Illumia', /\billumia\b/i, 'bollette', 'luce'],
  ['Octopus Energy', /octopus energy/i, 'bollette', 'luce'],
  // Telefonia e internet
  ['TIM', /\btim\b|telecom italia/i, 'bollette', 'internet'],
  ['Vodafone', /\bvodafone\b/i, 'bollette', 'internet'],
  ['WindTre', /wind\s?tre|\bwind\b/i, 'bollette', 'internet'],
  ['Fastweb', /\bfastweb\b/i, 'bollette', 'internet'],
  ['Iliad', /\biliad\b/i, 'bollette', 'cellulare'],
  ['ho. Mobile', /\bho\.?\s?mobile\b/i, 'bollette', 'cellulare'],
  ['Kena Mobile', /\bkena\b/i, 'bollette', 'cellulare'],
  ['Sky', /\bsky\b/i, 'abbonamenti', 'streaming'],
  // Supermercati
  ['Esselunga', /esselunga/i, 'spesa', null],
  ['Coop', /\bcoop\b|novacoop|unicoop/i, 'spesa', null],
  ['Conad', /\bconad\b/i, 'spesa', null],
  ['Carrefour', /carrefour/i, 'spesa', null],
  ['Lidl', /\blidl\b/i, 'spesa', null],
  ['Eurospin', /eurospin/i, 'spesa', null],
  ['Aldi', /\baldi\b/i, 'spesa', null],
  ['Penny Market', /\bpenny\b/i, 'spesa', null],
  ['Pam', /\bpam\b|panorama/i, 'spesa', null],
  ['Despar', /despar|interspar|eurospar/i, 'spesa', null],
  ['Famila', /\bfamila\b/i, 'spesa', null],
  ['Bennet', /\bbennet\b/i, 'spesa', null],
  ['Iper', /\biper\b|iperal/i, 'spesa', null],
  ['MD', /\bmd s\.?p\.?a|\bmd discount/i, 'spesa', null],
  ['Crai', /\bcrai\b/i, 'spesa', null],
  ['Sigma', /\bsigma\b/i, 'spesa', null],
  ['Todis', /\btodis\b/i, 'spesa', null],
  ['Tigre', /\btigre\b/i, 'spesa', null],
  // Carburante
  ['Eni', /\beni\b|\bagip\b|enilive/i, 'auto', 'carburante'],
  ['Q8', /\bq8\b|kuwait petroleum/i, 'auto', 'carburante'],
  ['IP', /\bip\b.*(carburant|stazione)|italiana petroli/i, 'auto', 'carburante'],
  ['Tamoil', /tamoil/i, 'auto', 'carburante'],
  ['Esso', /\besso\b/i, 'auto', 'carburante'],
  ['TotalEnergies', /totalenergies|totalerg/i, 'auto', 'carburante'],
  ['Repsol', /repsol/i, 'auto', 'carburante'],
  // Streaming e abbonamenti
  ['Netflix', /netflix/i, 'abbonamenti', 'streaming'],
  ['Spotify', /spotify/i, 'abbonamenti', 'streaming'],
  ['Disney+', /disney/i, 'abbonamenti', 'streaming'],
  ['DAZN', /\bdazn\b/i, 'abbonamenti', 'streaming'],
  ['Amazon Prime', /amazon prime|prime video/i, 'abbonamenti', 'streaming'],
];

/**
 * Parole chiave → categoria/sottocategoria.
 * Si usano se il fornitore non è noto, e per correggere
 * la sottocategoria (es. Hera può essere luce o acqua).
 */
const PAROLE_CHIAVE = [
  [/busta paga|cedolino|retribuzione|netto in busta|netto a pagare|prospetto paga/i, 'stipendio', null],
  [/servizio idrico|acquedotto|\bacqua\b|depurazione|fognatura/i, 'bollette', 'acqua'],
  [/energia elettrica|\bkwh\b|fornitura (di )?luce|\bpod\b/i, 'bollette', 'luce'],
  [/\btari\b|tassa rifiuti|igiene urbana|rifiuti/i, 'bollette', 'rifiuti'],
  [/fibra|\badsl\b|internet|linea fissa/i, 'bollette', 'internet'],
  [/ricarica|telefonia mobile|\bsim\b/i, 'bollette', 'cellulare'],
  [/benzina|gasolio|diesel|carburante|\bself\b|\bgpl\b|metano|litri|\blt\b/i, 'auto', 'carburante'],
  [/tassa automobilistica|bollo auto/i, 'auto', 'bollo'],
  [/pedaggio|autostrad|parcheggio/i, 'auto', 'pedaggi'],
  [/officina|tagliando|pneumatic|gommista|carrozzeria|revisione/i, 'auto', 'manutenzione-auto'],
  [/farmacia|parafarmacia|\bticket\b|farmac/i, 'salute', 'farmacia'],
  [/visita|ambulatorio|poliambulatorio|studio medico|dentist|odontoiatr/i, 'salute', 'visite'],
  [/ristorante|pizzeria|trattoria|osteria|\bbar\b|caff[eè]|coperto|sushi|pub\b|gelateria/i, 'ristoranti', null],
  [/condominio|amministrazione condominiale|rata condominiale/i, 'casa', 'condominio'],
  [/mutuo|rata mutuo/i, 'casa', 'mutuo'],
  [/\bimu\b|imposta municipale/i, 'tasse', 'imu'],
  [/palestra|fitness|\bgym\b/i, 'abbonamenti', 'palestra'],
  [/abbigliamento|calzature|scarpe|\bzara\b|\bh&m\b|ovs|decathlon/i, 'vestiti', null],
  [/supermercat|alimentari|ipermercat|market/i, 'spesa', null],
];

/** Parole che indicano l'importo da pagare, dalla più affidabile. */
const PAROLE_IMPORTO = [
  /netto\s+(in\s+busta|a\s+pagare|del\s+mese|da\s+corrispondere)/i,
  /totale\s+da\s+pagare/i,
  /importo\s+da\s+pagare/i,
  /totale\s+(bolletta|fattura|documento|complessivo)/i,
  /importo\s+(totale|pagato)/i,
  /totale\s+(euro|eur|€)/i,
  /\btotale\b(?!\s*(iva|imponibile|parziale|articoli|pezzi|sconti?))/i,
  /\bda\s+pagare\b/i,
  /pagamento\s+(elettronico|contante|carta|bancomat)/i,
  /\bimporto\b/i,
];

const NOMI_MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio',
  'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];


/* ---------- Importi ---------- */

// Un importo: 1.234,56 · 1234,56 · 12,50 · 12.50 (la O letta al posto dello 0 viene corretta prima)
const RE_IMPORTO = /(?:€\s*)?(\d{1,3}(?:[.'\s]\d{3})+,\d{2}|\d+[,.]\d{2})(?!\d)/g;

/** "1.234,56" → 123456 centesimi */
function importoInCentesimi(testo) {
  let t = testo.replace(/[\s']/g, '');
  if (/,\d{2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  const valore = Math.round(parseFloat(t) * 100);
  return Number.isFinite(valore) ? valore : null;
}

/** Tutti gli importi presenti in una riga. */
function importiNellaRiga(riga) {
  return [...riga.matchAll(RE_IMPORTO)].map((m) => importoInCentesimi(m[1])).filter((v) => v > 0);
}

/**
 * Cerca l'importo: prima nelle righe con le parole chiave
 * (sulla riga stessa o su quella dopo), poi, per gli
 * scontrini, prende il valore più alto.
 */
function trovaImporto(righe, eScontrino) {
  for (const parola of PAROLE_IMPORTO) {
    for (let i = 0; i < righe.length; i += 1) {
      if (!parola.test(righe[i])) continue;
      // Sulla stessa riga prendiamo l'ultimo importo (di solito a destra)
      const stessa = importiNellaRiga(righe[i]);
      if (stessa.length) return stessa[stessa.length - 1];
      // Altrimenti la riga successiva
      const dopo = importiNellaRiga(righe[i + 1] || '');
      if (dopo.length) return dopo[0];
    }
  }
  if (eScontrino) {
    const tutti = righe.flatMap(importiNellaRiga).filter((v) => v < 1_000_000); // < 10.000 €
    if (tutti.length) return Math.max(...tutti);
  }
  return null;
}


/* ---------- Date ---------- */

/** Controlla che la data abbia senso e la restituisce come "AAAA-MM-GG". */
function dataValida(giorno, mese, anno) {
  let a = Number(anno);
  if (a < 100) a += 2000;
  const m = Number(mese);
  const g = Number(giorno);
  if (a < 2000 || a > 2100 || m < 1 || m > 12 || g < 1 || g > 31) return null;
  const d = new Date(a, m - 1, g);
  if (d.getMonth() !== m - 1) return null; // es. 31/02
  return dataInTesto(d);
}

// 12/03/2026 · 12-03-26 · 12.03.2026
const RE_DATA = /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})\b/g;
// 12 marzo 2026
const RE_DATA_TESTO = new RegExp(`\\b(\\d{1,2})\\s+(${NOMI_MESI.join('|')})\\s+(\\d{4})\\b`, 'gi');

/** Tutte le date di una riga, nell'ordine in cui compaiono. */
function dateNellaRiga(riga) {
  const trovate = [];
  for (const m of riga.matchAll(RE_DATA)) {
    const d = dataValida(m[1], m[2], m[3]);
    if (d) trovate.push({ data: d, posizione: m.index });
  }
  for (const m of riga.matchAll(RE_DATA_TESTO)) {
    const d = dataValida(m[1], NOMI_MESI.indexOf(m[2].toLowerCase()) + 1, m[3]);
    if (d) trovate.push({ data: d, posizione: m.index });
  }
  return trovate.sort((a, b) => a.posizione - b.posizione).map((t) => t.data);
}

/**
 * La data della spesa.
 * Bollette: la SCADENZA (di solito è quando paghi); se non c'è,
 * la data di emissione. Scontrini: la prima data valida.
 */
function trovaData(righe, eScontrino) {
  const preferite = eScontrino
    ? [/\bdata\b/i]
    : [/scadenza|da pagare entro|pagare entro/i, /emess[ao]|emissione|data fattura|del\b/i];
  for (const parola of preferite) {
    for (let i = 0; i < righe.length; i += 1) {
      if (!parola.test(righe[i])) continue;
      const date = [...dateNellaRiga(righe[i]), ...dateNellaRiga(righe[i + 1] || '')];
      if (date.length) return date[0];
    }
  }
  // Prima data plausibile (non troppo nel futuro)
  const limite = dataInTesto(new Date(Date.now() + 120 * 86_400_000));
  return righe.flatMap(dateNellaRiga).find((d) => d <= limite) || null;
}

/** Il periodo di riferimento: "dal X al Y" o "X - Y". */
function trovaPeriodo(testo) {
  const date = '(\\d{1,2}[/\\-.]\\d{1,2}[/\\-.]\\d{2,4})';
  const modelli = [
    new RegExp(`dal\\s+${date}\\s+al\\s+${date}`, 'i'),
    new RegExp(`periodo[^\\d]{0,40}${date}\\s*[-–—a]+\\s*${date}`, 'i'),
    new RegExp(`${date}\\s*[-–—]\\s*${date}`),
  ];
  for (const modello of modelli) {
    const m = testo.match(modello);
    if (!m) continue;
    const [dal] = dateNellaRiga(m[1]);
    const [al] = dateNellaRiga(m[2]);
    if (dal && al && dal < al) return { periodoDal: dal, periodoAl: al };
  }
  return { periodoDal: '', periodoAl: '' };
}


/* ---------- Fornitore e categoria ---------- */

/**
 * Cerca il fornitore:
 * 1. tra quelli che hai già usato nelle tue spese (impara da te!)
 * 2. tra quelli noti
 * 3. per gli scontrini: la prima riga con lettere (l'insegna)
 */
function trovaFornitore(testo, righe, spesePassate, eScontrino) {
  const usati = [...new Set(spesePassate.map((s) => s.fornitore).filter((f) => f && f.length >= 3))]
    .sort((a, b) => b.length - a.length); // prima i nomi più lunghi (più specifici)
  for (const nome of usati) {
    const escape = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escape}\\b`, 'i').test(testo)) {
      const ultima = spesePassate.filter((s) => s.fornitore === nome)
        .sort((a, b) => (a.data < b.data ? 1 : -1))[0];
      return { fornitore: nome, categoriaId: ultima.categoriaId, sottocategoriaId: ultima.sottocategoriaId, daStorico: true };
    }
  }

  for (const [nome, regola, categoriaId, sottocategoriaId] of FORNITORI_NOTI) {
    if (regola.test(testo)) return { fornitore: nome, categoriaId, sottocategoriaId };
  }

  if (eScontrino) {
    const insegna = righe.slice(0, 5).find((r) => /[a-z]{3,}/i.test(r) && r.length <= 40
      && !/scontrino|documento|commerciale|fiscale|p\.?\s?iva|via\b|tel\b/i.test(r));
    if (insegna) {
      const pulita = insegna.replace(/[^\p{L}\d&'.\s-]/gu, '').trim();
      // "SUPERMERCATO ROSSI" → "Supermercato Rossi"
      return { fornitore: pulita.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) };
    }
  }
  return {};
}

/** Categoria da parole chiave. */
function categoriaDaParole(testo) {
  for (const [regola, categoriaId, sottocategoriaId] of PAROLE_CHIAVE) {
    if (regola.test(testo)) return { categoriaId, sottocategoriaId };
  }
  return {};
}


/* ---------- Funzione principale ---------- */

/**
 * Analizza il testo e restituisce i dati trovati.
 * @param {string} testo           il testo del documento
 * @param {Object} opzioni
 * @param {boolean} opzioni.eScontrino  true per foto/scontrini
 * @param {Array} opzioni.categorie      le categorie esistenti
 * @param {Array} opzioni.spesePassate   per riconoscere i tuoi fornitori
 */
export function analizzaTesto(testo, { eScontrino = false, categorie = [], spesePassate = [] } = {}) {
  // Correzioni tipiche dell'OCR: "O" al posto di "0" vicino ai numeri, spazi doppi
  const pulito = testo
    .replace(/(\d)[oO](?=\d)/g, (_, cifra) => `${cifra}0`)
    .replace(/(\d) ,(\d{2})\b/g, '$1,$2')
    .replace(/[ \t]+/g, ' ');
  const righe = pulito.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);

  const importo = trovaImporto(righe, eScontrino);
  const data = trovaData(righe, eScontrino);
  const periodo = eScontrino ? { periodoDal: '', periodoAl: '' } : trovaPeriodo(pulito);
  const daFornitore = trovaFornitore(pulito, righe, spesePassate, eScontrino);
  const daParole = categoriaDaParole(pulito);

  // Categoria: dal fornitore; la sottocategoria la correggono le parole
  // chiave (es. Hera + "servizio idrico" → acqua) se della stessa categoria
  let categoriaId = daFornitore.categoriaId || daParole.categoriaId || null;
  let sottocategoriaId = daFornitore.sottocategoriaId || null;
  if (!daFornitore.daStorico && daParole.categoriaId === categoriaId && daParole.sottocategoriaId) {
    sottocategoriaId = daParole.sottocategoriaId;
  }
  if (!daFornitore.categoriaId) sottocategoriaId = daParole.sottocategoriaId || null;

  // Proponiamo solo categorie e sottocategorie che esistono ancora
  const categoria = categorie.find((c) => c.id === categoriaId && !c.nascosta);
  if (!categoria) {
    categoriaId = null;
    sottocategoriaId = null;
  } else if (!categoria.sottocategorie.some((s) => s.id === sottocategoriaId)) {
    sottocategoriaId = null;
  }

  // Una descrizione breve: "Bolletta luce", oppure il nome del negozio
  const nomeSotto = categoria?.sottocategorie.find((s) => s.id === sottocategoriaId)?.nome;
  let descrizione = daFornitore.fornitore || '';
  if (categoriaId === 'bollette' && nomeSotto) descrizione = `Bolletta ${nomeSotto.toLowerCase()}`;
  if (categoriaId === 'stipendio') descrizione = 'Stipendio';

  return {
    importo,
    data,
    ...periodo,
    fornitore: daFornitore.fornitore || '',
    categoriaId,
    sottocategoriaId,
    descrizione,
  };
}
