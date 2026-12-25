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
 * livello: 'ok', 'attento' (dall'85%) oppure 'oltre'
 */
export function statoBudget(speso, limite) {
  const quota = speso / limite;
  let livello = 'ok';
  if (quota >= 0.85) livello = 'attento';
  if (speso > limite) livello = 'oltre';
  return { percentuale: Math.round(quota * 100), restano: limite - speso, livello };
}

/** Giorni che mancano alla fine del mese, oggi compreso. */
export function giorniRimasti(oggi) {
  return giorniTra(oggi, aggiungiMesi(`${oggi.slice(0, 8)}01`, 1));
}

/**
 * I mesi completi (al massimo 3) prima di quello indicato, come
 * "AAAA-MM". Non torna più indietro della prima spesa registrata.
 */
function mesiPrecedenti(spese, mese) {
  if (!spese.length) return [];
  const primo = spese.reduce((min, s) => (s.data < min ? s.data : min), '9999').slice(0, 7);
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
 * Quanto spenderai entro fine mese, più o meno:
 *   speso finora + quello che di solito spendi da qui a fine mese
 * "Di solito" = media dei 3 mesi scorsi, contando solo i giorni
 * successivi a oggi. È meglio che moltiplicare la media giornaliera:
 * il mutuo pagato il giorno 1 non viene contato trenta volte.
 * Se le scadenze già note valgono di più della media, vincono loro.
 *
 * @param {Object[]} spese       tutte le spese (solo tipo spesa)
 * @param {Object[]} scadenze    ricorrenze attive di tipo spesa
 * @returns {number|null}        centesimi, null se manca lo storico
 */
export function previsioneFineMese(spese, scadenze, oggi) {
  const mese = oggi.slice(0, 7);
  const mesi = mesiPrecedenti(spese, mese);
  if (!mesi.length) return null;

  const giorno = oggi.slice(8);
  let speso = 0;
  let restoAbituale = 0;
  let restoGiaInserito = 0; // movimenti di questo mese con data futura
  for (const s of spese) {
    const m = s.data.slice(0, 7);
    if (m === mese) {
      if (s.data <= oggi) speso += s.importo;
      else restoGiaInserito += s.importo;
    } else if (s.data.slice(8) > giorno && mesi.includes(m)) restoAbituale += s.importo;
  }
  const note = scadenze
    .filter((r) => r.importo && r.prossimaScadenza.slice(0, 7) <= mese)
    .reduce((t, r) => t + r.importo, 0);
  return speso + Math.max(Math.round(restoAbituale / mesi.length), note + restoGiaInserito);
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
