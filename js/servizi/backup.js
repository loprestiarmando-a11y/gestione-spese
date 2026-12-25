/* ==========================================================
   SERVIZIO BACKUP - esportazione e importazione dei dati
   ----------------------------------------------------------
   Tre formati:
   - JSON completo: TUTTO (spese, categorie, ricorrenze,
     impostazioni e allegati). È il vero backup: si reimporta.
   - JSON leggero: come sopra ma senza foto e PDF (più piccolo).
   - CSV: solo l'elenco delle spese, da aprire con Excel.
     Non si reimporta: serve per consultare o fare calcoli.

   Sull'iPhone il file viene "condiviso": scegli "Salva su File"
   e poi la cartella di iCloud Drive. Sul computer viene
   scaricato nella cartella Download.
   ========================================================== */

import {
  ARCHIVI, leggiTutti, sostituisciTutto, salvaImpostazione, leggiImpostazione,
} from '../db.js';
import { mappaCategorie, nomeSottocategoria } from './categorie.js';
import { oggi, centesimiInTesto, giorniTra } from '../utils.js';
import { TIPI_MOVIMENTO, tipoDi } from '../dati-iniziali.js';

const NOME_APP = 'gestione-spese';
const VERSIONE_BACKUP = 1;

// Impostazioni che non entrano nel backup e che il ripristino non tocca
const DEL_DISPOSITIVO = ['pin', 'minuti-riblocco'];

// Ogni quanti giorni l'app ti ricorda di fare il backup
export const GIORNI_PROMEMORIA_BACKUP = 30;


/* ---------- Conversioni per gli allegati ----------
   Il JSON contiene solo testo: le foto/PDF vanno trasformati
   in testo (formato "base64") e poi riconvertiti all'import. */

function blobInTesto(blob) {
  return new Promise((risolvi, rifiuta) => {
    const lettore = new FileReader();
    lettore.onload = () => risolvi(lettore.result); // "data:image/jpeg;base64,...."
    lettore.onerror = () => rifiuta(lettore.error);
    lettore.readAsDataURL(blob);
  });
}

async function testoInBlob(testo) {
  const risposta = await fetch(testo);
  return risposta.blob();
}


/* ---------- Consegna del file all'utente ---------- */

/** Vero sui dispositivi touch (telefono, tablet). */
export function eDispositivoTouch() {
  return window.matchMedia('(pointer: coarse)').matches;
}

/**
 * Sul telefono apre il menu "Condividi" (→ Salva su File → iCloud).
 * Sul computer scarica il file.
 * @returns {'condiviso'|'annullato'|'scaricato'} con "scaricato" non
 *   possiamo sapere se il file è arrivato davvero
 */
export async function consegnaFile(file) {

  if (eDispositivoTouch() && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'condiviso';
    } catch (errore) {
      if (errore.name === 'AbortError') return 'annullato'; // l'utente ha chiuso il menu
      // altri errori: proviamo con lo scaricamento classico
    }
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'scaricato';
}


/* ---------- Esportazione JSON ---------- */

/**
 * Prepara il file di backup, senza ancora consegnarlo.
 * Sono due passi perché l'iPhone apre "Condividi" solo subito dopo
 * un tocco: con molte foto la preparazione dura troppo.
 * @param {boolean} conAllegati  false = senza foto e PDF
 * @returns {Promise<File>}
 */
export async function preparaBackup(conAllegati = true) {
  const dati = {};
  for (const nome of ARCHIVI) {
    dati[nome] = await leggiTutti(nome);
  }

  // Il codice di blocco è del dispositivo, non dei dati
  dati.impostazioni = dati.impostazioni.filter((v) => !DEL_DISPOSITIVO.includes(v.chiave));

  if (conAllegati) {
    dati.allegati = await Promise.all(dati.allegati.map(async (a) => ({
      ...a, blob: await blobInTesto(a.blob),
    })));
  } else {
    dati.allegati = [];
  }

  const backup = {
    app: NOME_APP,
    versione: VERSIONE_BACKUP,
    esportatoIl: new Date().toISOString(),
    conAllegati,
    dati,
  };

  const nomeFile = `backup-spese-${oggi()}${conAllegati ? '' : '-senza-allegati'}.json`;
  return new File([JSON.stringify(backup)], nomeFile, { type: 'application/json' });
}

/** Da chiamare solo quando il file è stato salvato davvero. */
export async function segnaBackupFatto() {
  await salvaImpostazione('ultimo-backup', oggi());
}


/* ---------- Importazione JSON ---------- */

/**
 * Legge un file di backup e restituisce un riepilogo, SENZA
 * ancora toccare i dati: prima chiediamo conferma all'utente.
 */
export async function leggiFileBackup(file) {
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw new Error('Il file non è un backup valido (non è un JSON leggibile).');
  }
  if (backup.app !== NOME_APP || !backup.dati) {
    throw new Error('Questo file non è un backup di Gestione Spese.');
  }
  if (backup.versione > VERSIONE_BACKUP) {
    throw new Error('Il backup è stato creato da una versione più recente dell\'app.');
  }
  // Un file rovinato sostituirebbe dati buoni con dati inutilizzabili
  const speseValide = Array.isArray(backup.dati.spese) && backup.dati.spese.every(
    (s) => Number.isFinite(s?.importo) && /^\d{4}-\d{2}-\d{2}$/.test(s.data),
  );
  if (!speseValide || !Array.isArray(backup.dati.categorie)) {
    throw new Error('Il backup è danneggiato o incompleto: i tuoi dati attuali non sono stati toccati.');
  }
  return {
    backup,
    riepilogo: {
      data: backup.esportatoIl,
      conAllegati: backup.conAllegati !== false,
      spese: backup.dati.spese?.length || 0,
      allegati: backup.dati.allegati?.length || 0,
      ricorrenze: backup.dati.ricorrenze?.length || 0,
    },
  };
}

/**
 * Sostituisce tutti i dati attuali con quelli del backup.
 * Se il backup è "senza allegati", restano le foto e i PDF già qui,
 * ma solo se appartengono davvero allo stesso movimento: su un altro
 * dispositivo lo stesso numero può indicare un documento diverso.
 * Il codice di blocco di questo dispositivo non cambia.
 */
export async function ripristinaBackup(backup) {
  const dati = { ...backup.dati };
  const miei = (await leggiTutti('impostazioni')).filter((v) => DEL_DISPOSITIVO.includes(v.chiave));
  dati.impostazioni = [
    ...(dati.impostazioni || []).filter((v) => !DEL_DISPOSITIVO.includes(v.chiave)), ...miei,
  ];

  if (backup.conAllegati === false) {
    const chiave = (s) => `${s.creataIl}|${s.allegatoId}`;
    const presenti = new Set((await leggiTutti('spese')).filter((s) => s.allegatoId).map(chiave));
    dati.spese = dati.spese.map((s) => (s.allegatoId && !presenti.has(chiave(s)) ? { ...s, allegatoId: null } : s));
    const usati = new Set(dati.spese.map((s) => s.allegatoId));
    dati.allegati = (await leggiTutti('allegati')).filter((a) => usati.has(a.id));
  } else {
    dati.allegati = await Promise.all((dati.allegati || []).map(async (a) => ({
      ...a, blob: await testoInBlob(a.blob),
    })));
  }

  await sostituisciTutto(dati);

  // Il backup appena ripristinato conta come "ultimo backup"
  await salvaImpostazione('ultimo-backup', backup.esportatoIl.slice(0, 10));
}


/* ---------- Esportazione CSV (per Excel) ---------- */

/**
 * Racchiude un valore tra virgolette se serve.
 * Excel italiano usa il punto e virgola come separatore.
 */
function cellaCSV(valore) {
  const testo = String(valore ?? '');
  return /[";\n\r]/.test(testo) ? `"${testo.replace(/"/g, '""')}"` : testo;
}

export async function esportaCSV() {
  const categorie = await mappaCategorie();
  const spese = (await leggiTutti('spese')).sort((a, b) => (a.data < b.data ? -1 : 1));

  const intestazione = ['Data', 'Tipo', 'Importo', 'Categoria', 'Sottocategoria', 'Descrizione',
    'Fornitore', 'Metodo di pagamento', 'Periodo dal', 'Periodo al', 'Note', 'Allegato'];

  const righe = spese.map((s) => {
    const categoria = categorie.get(s.categoriaId);
    return [
      s.data.split('-').reverse().join('/'),   // 2026-12-02 → 02/12/2026
      TIPI_MOVIMENTO.find((t) => t.id === tipoDi(s))?.nome || 'Spesa',
      centesimiInTesto(s.importo),             // 12,50 (virgola: Excel la capisce)
      categoria?.nome || '',
      nomeSottocategoria(categoria, s.sottocategoriaId),
      s.descrizione, s.fornitore, s.metodo,
      s.periodoDal ? s.periodoDal.split('-').reverse().join('/') : '',
      s.periodoAl ? s.periodoAl.split('-').reverse().join('/') : '',
      s.note,
      s.allegatoId ? 'sì' : '',
    ].map(cellaCSV).join(';');
  });

  // "﻿" all'inizio dice a Excel che il file è in UTF-8 (accenti corretti)
  const contenuto = `﻿${[intestazione.join(';'), ...righe].join('\r\n')}`;
  return consegnaFile(new File([contenuto], `spese-${oggi()}.csv`, { type: 'text/csv' }));
}


/* ---------- Promemoria ---------- */

/**
 * Quanti giorni sono passati dall'ultimo backup.
 * null = mai fatto.
 */
export async function giorniDallUltimoBackup() {
  const ultimo = await leggiImpostazione('ultimo-backup');
  return ultimo ? giorniTra(ultimo, oggi()) : null;
}
