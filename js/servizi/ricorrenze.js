/* ==========================================================
   SERVIZIO RICORRENZE - spese che si ripetono
   ----------------------------------------------------------
   Una "ricorrenza" descrive una spesa periodica:

   {
     id, nome:            'Mutuo'
     tipo:                'automatica' | 'promemoria'
     importo:             centesimi (obbligatorio se automatica)
     categoriaId, sottocategoriaId, fornitore, metodo,
     frequenza:           ogni quanti MESI (1, 2, 3, 6, 12)
     prossimaScadenza:    'AAAA-MM-GG'
     giorno:              giorno del mese preferito (es. 31)
     preavviso:           giorni di anticipo per l'avviso
     fine:                'AAAA-MM-GG' facoltativa (es. fine del mutuo)
     attiva:              true/false
   }

   - AUTOMATICA (es. mutuo, importo fisso): quando arriva la
     scadenza l'app crea la spesa da sola, all'apertura.
   - PROMEMORIA (es. bollette, importo variabile): l'app te la
     mostra nella Home; tocchi "Registra" e inserisci l'importo.
   ========================================================== */

import { leggiTutti, salva, salvaInsieme } from '../db.js';
import { tipoDi } from '../dati-iniziali.js';
import { oggi, aggiungiMesi, giorniTra, dataInTesto } from '../utils.js';

export const FREQUENZE = [
  [1, 'Ogni mese'],
  [2, 'Ogni 2 mesi'],
  [3, 'Ogni 3 mesi'],
  [4, 'Ogni 4 mesi'],
  [6, 'Ogni 6 mesi'],
  [12, 'Ogni anno'],
];

export function nomeFrequenza(mesi) {
  return FREQUENZE.find(([m]) => m === mesi)?.[1] || `Ogni ${mesi} mesi`;
}

/** Calcola la scadenza successiva a quella attuale. */
export function scadenzaSuccessiva(ricorrenza) {
  return aggiungiMesi(ricorrenza.prossimaScadenza, ricorrenza.frequenza, ricorrenza.giorno);
}

/** Vero se la ricorrenza è finita (superata la data di fine). */
function eConclusa(ricorrenza, data) {
  return Boolean(ricorrenza.fine) && data > ricorrenza.fine;
}

/**
 * La ricorrenza spostata alla scadenza successiva (dopo un
 * pagamento registrato o un "salta"). Se supera la data di
 * fine, è disattivata. Non salva nulla.
 */
export function dopoIlPagamento(ricorrenza) {
  const prossima = scadenzaSuccessiva(ricorrenza);
  return { ...ricorrenza, prossimaScadenza: prossima, attiva: !eConclusa(ricorrenza, prossima) };
}

export async function segnaComePagata(ricorrenza) {
  await salva('ricorrenze', dopoIlPagamento(ricorrenza));
}

/**
 * Il contrario: elimini il pagamento di una scadenza, quindi la
 * scadenza torna da pagare. Restituisce la ricorrenza corretta, o
 * null se nel frattempo è andata avanti (allora non si tocca).
 */
export function primaDelPagamento(ricorrenza, scadenza) {
  if (!ricorrenza || !scadenza) return null;
  const attesa = scadenzaSuccessiva({ ...ricorrenza, prossimaScadenza: scadenza });
  if (ricorrenza.prossimaScadenza !== attesa) return null;
  return {
    ...ricorrenza,
    prossimaScadenza: scadenza,
    attiva: ricorrenza.attiva || eConclusa(ricorrenza, attesa),
  };
}

/**
 * Crea le spese AUTOMATICHE arrivate a scadenza.
 * Va chiamata a ogni apertura dell'app. Se l'app non viene
 * aperta per mesi, recupera tutte le scadenze arretrate.
 * Restituisce quante spese ha creato.
 */
export async function creaSpeseAutomatiche() {
  const ricorrenze = await leggiTutti('ricorrenze');
  const categorie = new Map((await leggiTutti('categorie')).map((c) => [c.id, c]));
  const dataDiOggi = oggi();
  let create = 0;

  for (const originale of ricorrenze) {
    if (!originale.attiva || originale.tipo !== 'automatica' || !originale.importo) continue;

    const r = { ...originale };
    const daSalvare = [];
    // "while": se sono passate più scadenze, le crea tutte
    while (r.attiva && r.prossimaScadenza <= dataDiOggi) {
      if (eConclusa(r, r.prossimaScadenza)) {
        r.attiva = false;
        break;
      }
      const adesso = new Date().toISOString();
      daSalvare.push(['spese', {
        data: r.prossimaScadenza,
        importo: r.importo,
        // spesa, entrata o investimento: lo dice la categoria
        tipo: tipoDi(categorie.get(r.categoriaId)),
        categoriaId: r.categoriaId,
        sottocategoriaId: r.sottocategoriaId || null,
        descrizione: r.nome,
        fornitore: r.fornitore || '',
        metodo: r.metodo || '',
        periodoDal: '',
        periodoAl: '',
        note: 'Inserito automaticamente (ricorrenza)',
        ricorrenzaId: r.id,
        creataIl: adesso,
        modificataIl: adesso,
      }]);
      r.prossimaScadenza = scadenzaSuccessiva(r);
      if (eConclusa(r, r.prossimaScadenza)) r.attiva = false;
    }

    if (r.prossimaScadenza !== originale.prossimaScadenza || r.attiva !== originale.attiva) {
      // Spese e nuova scadenza insieme: se l'app viene chiusa a metà,
      // alla riapertura non si creano doppioni
      await salvaInsieme([...daSalvare, ['ricorrenze', r]]);
      create += daSalvare.length;
    }
  }
  return create;
}

/**
 * Le scadenze da mostrare nella Home: quelle già passate (da
 * registrare) e quelle entro i prossimi "giorni".
 * Ogni elemento ha in più: giorniMancanti (negativo = in ritardo).
 */
export async function prossimeScadenze(giorni = 30) {
  const limite = dataInTesto(new Date(Date.now() + giorni * 86_400_000));
  const dataDiOggi = oggi();
  const ricorrenze = await leggiTutti('ricorrenze');
  return ricorrenze
    .filter((r) => r.attiva && r.prossimaScadenza <= limite)
    .map((r) => ({ ...r, giorniMancanti: giorniTra(dataDiOggi, r.prossimaScadenza) }))
    .sort((a, b) => (a.prossimaScadenza < b.prossimaScadenza ? -1 : 1));
}

/** "tra 3 giorni", "oggi", "scaduta da 2 giorni" */
export function descriviGiorni(n) {
  if (n === 0) return 'oggi';
  if (n === 1) return 'domani';
  if (n > 1) return `tra ${n} giorni`;
  if (n === -1) return 'scaduta ieri';
  return `scaduta da ${-n} giorni`;
}

/**
 * Modelli pronti per creare velocemente le ricorrenze più comuni.
 * Si sceglie il modello e poi si completano importo e date.
 */
export const MODELLI = [
  { nome: 'Mutuo', tipo: 'automatica', categoriaId: 'casa', sottocategoriaId: 'mutuo', frequenza: 1, metodo: 'Addebito in conto' },
  { nome: 'Assicurazione casa', tipo: 'promemoria', categoriaId: 'casa', sottocategoriaId: 'assicurazione-casa', frequenza: 6 },
  { nome: 'Condominio', tipo: 'promemoria', categoriaId: 'casa', sottocategoriaId: 'condominio', frequenza: 12 },
  { nome: 'Bolletta luce', tipo: 'promemoria', categoriaId: 'bollette', sottocategoriaId: 'luce', frequenza: 1 },
  { nome: 'Bolletta acqua', tipo: 'promemoria', categoriaId: 'bollette', sottocategoriaId: 'acqua', frequenza: 1 },
  { nome: 'Internet', tipo: 'promemoria', categoriaId: 'bollette', sottocategoriaId: 'internet', frequenza: 1 },
  { nome: 'Bollo auto', tipo: 'promemoria', categoriaId: 'auto', sottocategoriaId: 'bollo', frequenza: 12 },
  { nome: 'Assicurazione auto', tipo: 'promemoria', categoriaId: 'auto', sottocategoriaId: 'assicurazione-auto', frequenza: 12 },
  { nome: 'Palestra', tipo: 'promemoria', categoriaId: 'abbonamenti', sottocategoriaId: 'palestra', frequenza: 12 },
  { nome: 'Stipendio', tipo: 'promemoria', categoriaId: 'stipendio', sottocategoriaId: null, frequenza: 1, metodo: 'Bonifico' },
  { nome: 'Investimento mensile', tipo: 'automatica', categoriaId: 'investimenti', sottocategoriaId: 'pac', frequenza: 1, importo: 20000, metodo: 'Addebito in conto' },
];
