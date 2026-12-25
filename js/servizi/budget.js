/* ==========================================================
   SERVIZIO BUDGET - limiti di spesa, previsioni, osservazioni
   ----------------------------------------------------------
   Il budget è salvato tra le impostazioni (quindi finisce nel
   backup) in questa forma, con gli importi in centesimi:
     { totale: 150000, categorie: { ristoranti: 12000, ... } }

   Le funzioni di calcolo ricevono i dati e la data di oggi come
   parametri: così si possono provare da sole (cartella test/).
   ========================================================== */

import { leggiImpostazione, salvaImpostazione } from '../db.js';
import { aggiungiMesi, giorniTra } from '../utils.js';

const MESI_DI_RIFERIMENTO = 3;

export async function leggiBudget() {
  const salvato = await leggiImpostazione('budget');
  return { totale: salvato?.totale || null, categorie: salvato?.categorie || {} };
}

export function salvaBudget(budget) {
  return salvaImpostazione('budget', budget);
}

/**
 * A che punto è un budget.
 * livello: 'ok', 'oltre' (già superato) oppure 'attento': se a fine
 * mese si prevede di superarlo o, senza previsione, dall'85% in su.
 */
export function statoBudget(speso, limite, previsione = null) {
  const quota = speso / limite;
  let livello = 'ok';
  if (previsione === null ? quota >= 0.85 : previsione > limite) livello = 'attento';
  if (speso > limite) livello = 'oltre';
  return { percentuale: Math.round(quota * 100), restano: limite - speso, livello };
}

/** Giorni che mancano alla fine del mese, oggi compreso. */
export function giorniRimasti(oggi) {
  return giorniTra(oggi, aggiungiMesi(`${oggi.slice(0, 8)}01`, 1));
}

/** Quanti giorni ha un mese "AAAA-MM". */
export function giorniDelMese(mese) {
  const [a, m] = mese.split('-').map(Number);
  return new Date(a, m, 0).getDate();
}

/**
 * I mesi completi (al massimo 3) prima di quello indicato, come
 * "AAAA-MM". Il mese in cui hai cominciato a usare l'app conta solo
 * se hai iniziato entro il giorno 5: altrimenti è un mese a metà.
 */
function mesiPrecedenti(spese, mese) {
  if (!spese.length) return [];
  const inizio = spese.reduce((min, s) => (s.data < min ? s.data : min), '9999');
  const primo = Number(inizio.slice(8)) <= 5
    ? inizio.slice(0, 7)
    : aggiungiMesi(`${inizio.slice(0, 7)}-01`, 1).slice(0, 7);
  return Array.from({ length: MESI_DI_RIFERIMENTO }, (_, i) => aggiungiMesi(`${mese}-01`, -1 - i).slice(0, 7))
    .filter((m) => m >= primo);
}

/** Spesa media mensile per categoria nei mesi precedenti: { totale, categorie } */
export function medieMensili(spese, mese) {
  const mesi = mesiPrecedenti(spese, mese);
  const somme = { totale: 0, categorie: {} };
  for (const s of spese) {
    if (!mesi.includes(s.data.slice(0, 7))) continue;
    somme.totale += s.importo;
    somme.categorie[s.categoriaId] = (somme.categorie[s.categoriaId] || 0) + s.importo;
  }
  const media = (n) => Math.round(n / (mesi.length || 1));
  return {
    mesi: mesi.length,
    totale: media(somme.totale),
    categorie: Object.fromEntries(Object.entries(somme.categorie).map(([id, n]) => [id, media(n)])),
  };
}

/**
 * Il quadro delle spese del mese, usato da tutta la Home:
 *   speso       movimenti fino a oggi
 *   impegnato   soldi già destinati ma non ancora usciti: movimenti
 *               con data futura + scadenze da pagare entro fine mese
 *   previsione  speso + impegnato + quello che di solito spendi da qui
 *               a fine mese (media dei mesi scorsi); null senza storico
 *
 * Perché non moltiplicare la media giornaliera? Il mutuo pagato il
 * giorno 1 verrebbe contato trenta volte.
 * Per non contare due volte la stessa cosa, dalle abitudini si tolgono
 * le voci già impegnate o già pagate (es. la bolletta in scadenza).
 *
 * @param {Object[]} spese       tutte le spese (solo tipo spesa)
 * @param {Object[]} scadenze    ricorrenze attive di tipo spesa
 */
export function situazioneMese(spese, scadenze, oggi) {
  const mese = oggi.slice(0, 7);
  const giorno = Number(oggi.slice(8));
  const ultimo = giorniDelMese(mese);
  const fineMese = `${mese}-${ultimo}`;

  const delMese = spese.filter((s) => s.data.slice(0, 7) === mese);
  const futuri = delMese.filter((s) => s.data > oggi);
  const somma = (elenco) => elenco.reduce((t, s) => t + s.importo, 0);
  const speso = somma(delMese) - somma(futuri);

  // Le scadenze arretrate possono essere più d'una per la stessa ricorrenza
  const inArrivo = scadenze.filter((r) => r.prossimaScadenza <= fineMese);
  let daPagare = 0;
  for (const r of inArrivo) {
    for (let d = r.prossimaScadenza; d <= fineMese && !(r.fine && d > r.fine); d = aggiungiMesi(d, r.frequenza, r.giorno)) {
      daPagare += r.importo || 0;
    }
  }
  const impegnato = somma(futuri) + daPagare;

  const mesi = mesiPrecedenti(spese, mese);
  if (!mesi.length) return { speso, impegnato, previsione: null };

  // Voci di cui sappiamo già tutto: non vanno aggiunte anche come "abitudine"
  const pagate = new Set(delMese.map((s) => s.ricorrenzaId).filter(Boolean));
  const note = [
    ...inArrivo.filter((r) => r.importo).map((r) => ({ ...r, nota: r.nome, ricorrenzaId: r.id })),
    ...futuri.map((s) => ({ ...s, nota: s.descrizione })),
  ];
  const giaNota = (s) => pagate.has(s.ricorrenzaId) || note.some((n) => (
    (n.ricorrenzaId && n.ricorrenzaId === s.ricorrenzaId)
    || (n.categoriaId === s.categoriaId && (n.sottocategoriaId
      ? n.sottocategoriaId === s.sottocategoriaId
      : Boolean(n.nota) && n.nota.toLowerCase() === s.descrizione?.toLowerCase()))));

  let dopoOggi = 0;
  let nelGiornoDiOggi = 0;
  for (const s of spese) {
    if (!mesi.includes(s.data.slice(0, 7)) || giaNota(s)) continue;
    const g = Math.min(Number(s.data.slice(8)), ultimo); // il 31 in un mese di 30 giorni
    if (g > giorno) dopoOggi += s.importo;
    else if (g === giorno) nelGiornoDiOggi += s.importo;
  }
  const media = (n) => Math.round(n / mesi.length);
  // La giornata di oggi non è finita: manca l'abituale meno il già registrato
  const restoDiOggi = Math.max(0, media(nelGiornoDiOggi) - somma(delMese.filter((s) => s.data === oggi)));
  return { speso, impegnato, previsione: speso + impegnato + media(dopoOggi) + restoDiOggi };
}

/** Le categorie usate più spesso negli ultimi 90 giorni (almeno 3 volte). */
export function categoriePiuUsate(movimenti, oggi, quante = 3) {
  const volte = {};
  for (const m of movimenti) {
    if (m.ricorrenzaId || m.data > oggi || giorniTra(m.data, oggi) > 90) continue;
    volte[m.categoriaId] = (volte[m.categoriaId] || 0) + 1;
  }
  return Object.keys(volte).filter((id) => volte[id] >= 3)
    .sort((a, b) => volte[b] - volte[a]).slice(0, quante);
}

/**
 * Spesa accumulata giorno per giorno in un mese.
 * Oggetto risultato: [giorno1, giorno1+2, ...]; dopo "fino" (il
 * giorno di oggi) i valori sono null, perché non si sanno ancora.
 */
export function cumulata(spese, mese, giorni, fino = giorni) {
  const perGiorno = new Array(giorni).fill(0);
  for (const s of spese) {
    if (s.data.slice(0, 7) !== mese) continue;
    perGiorno[Math.min(Number(s.data.slice(8)), giorni) - 1] += s.importo;
  }
  let totale = 0;
  return perGiorno.map((v, i) => {
    totale += v;
    return i < fino ? totale : null;
  });
}

/**
 * I movimenti che inserisci più spesso (almeno 5 volte in 90
 * giorni: così restano fuori quelli mensili, come il mutuo):
 * la Home li propone per registrarli con due tocchi.
 */
export function movimentiFrequenti(movimenti, oggi, quanti = 4) {
  const gruppi = new Map();
  for (const m of movimenti) {
    const nome = m.descrizione || m.fornitore;
    if (!nome || m.ricorrenzaId || m.data > oggi || giorniTra(m.data, oggi) > 90) continue;
    const chiave = `${m.categoriaId}|${m.sottocategoriaId || ''}|${nome.toLowerCase()}`;
    const g = gruppi.get(chiave) || { volte: 0, ultimo: m };
    g.volte += 1;
    if (m.data > g.ultimo.data) g.ultimo = m;
    gruppi.set(chiave, g);
  }
  return [...gruppi.values()]
    .filter((g) => g.volte >= 5)
    .sort((a, b) => b.volte - a.volte)
    .slice(0, quanti)
    .map((g) => g.ultimo);
}

/**
 * Le categorie che si sono allontanate di più dalla loro media dei
 * 3 mesi prima. Ignora le differenze piccole (sotto i 20 € o il 20%).
 * @returns {{categoriaId:string, differenza:number, media:number}[]}
 */
export function scostamenti(spese, mese, quanti = 3) {
  const medie = medieMensili(spese, mese);
  if (medie.mesi < 2) return [];
  const attuali = {};
  for (const s of spese) {
    if (s.data.slice(0, 7) === mese) attuali[s.categoriaId] = (attuali[s.categoriaId] || 0) + s.importo;
  }
  return [...new Set([...Object.keys(attuali), ...Object.keys(medie.categorie)])]
    .map((categoriaId) => {
      const media = medie.categorie[categoriaId] || 0;
      return { categoriaId, media, differenza: (attuali[categoriaId] || 0) - media };
    })
    .filter((v) => Math.abs(v.differenza) >= 2000 && Math.abs(v.differenza) >= v.media * 0.2)
    .sort((a, b) => Math.abs(b.differenza) - Math.abs(a.differenza))
    .slice(0, quanti);
}
