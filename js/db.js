/* ==========================================================
   DB.JS - il database dell'app
   ----------------------------------------------------------
   I dati vengono salvati in IndexedDB, un database che ogni
   browser (anche Safari su iPhone) tiene DENTRO il dispositivo.
   Niente viene inviato su internet.

   Il database è diviso in "archivi" (pensali come cassetti):
   - spese         → ogni spesa inserita
   - categorie     → categorie e sottocategorie
   - ricorrenze    → mutuo, bollo, bollette... (Tappa 7)
   - allegati      → foto e PDF collegati alle spese (Tappa 3)
   - impostazioni  → preferenze varie (es. data ultimo backup)

   Gli altri file dell'app NON parlano direttamente con
   IndexedDB: usano solo le funzioni "export" di questo file.
   Così, se un giorno cambiamo il modo di salvare, si tocca
   solo questo file.
   ========================================================== */

import { cancellaBozza } from './servizi/bozza.js';

import { CATEGORIE_INIZIALI, CATEGORIE_ENTRATE_INVESTIMENTI } from './dati-iniziali.js';

const NOME_DB = 'gestione-spese';

// Se in futuro cambiamo la struttura del database, si aumenta
// questo numero e si aggiunge la modifica in "aggiornaStruttura".
const VERSIONE_DB = 1;

// Il database viene aperto una volta sola e poi riutilizzato
let promessaDb = null;


/* ---------- Apertura e creazione ---------- */

/**
 * Crea gli archivi la prima volta che l'app viene aperta
 * (o li aggiorna quando VERSIONE_DB aumenta).
 */
function aggiornaStruttura(db, versionePrecedente) {
  if (versionePrecedente < 1) {
    // "keyPath: 'id'" = ogni oggetto ha un campo id che lo identifica.
    // "autoIncrement" = l'id (1, 2, 3...) lo assegna il database.
    const spese = db.createObjectStore('spese', { keyPath: 'id', autoIncrement: true });
    // Gli "indici" permettono di cercare velocemente per data o categoria
    spese.createIndex('data', 'data');
    spese.createIndex('categoriaId', 'categoriaId');

    db.createObjectStore('categorie', { keyPath: 'id' });
    db.createObjectStore('ricorrenze', { keyPath: 'id', autoIncrement: true });
    db.createObjectStore('allegati', { keyPath: 'id', autoIncrement: true });
    db.createObjectStore('impostazioni', { keyPath: 'chiave' });
  }
}

function apriDb() {
  if (!promessaDb) {
    promessaDb = new Promise((risolvi, rifiuta) => {
      const richiesta = indexedDB.open(NOME_DB, VERSIONE_DB);
      richiesta.onupgradeneeded = (evento) => aggiornaStruttura(richiesta.result, evento.oldVersion);
      richiesta.onsuccess = () => risolvi(richiesta.result);
      richiesta.onerror = () => rifiuta(richiesta.error);
    });
  }
  return promessaDb;
}


/* ---------- Funzioni di servizio interne ----------
   IndexedDB è un po' scomodo da usare "a mano": queste due
   funzioni lo rendono compatibile con "await". */

/** Trasforma una richiesta IndexedDB in una Promise. */
function attendi(richiesta) {
  return new Promise((risolvi, rifiuta) => {
    richiesta.onsuccess = () => risolvi(richiesta.result);
    richiesta.onerror = () => rifiuta(richiesta.error);
  });
}

/**
 * Esegue un'operazione su un archivio e aspetta che sia
 * davvero completata (scritta su disco).
 * @param {string} nomeArchivio  es. 'spese'
 * @param {'readonly'|'readwrite'} modalita
 * @param {(archivio) => IDBRequest} azione
 */
async function operazione(nomeArchivio, modalita, azione) {
  const db = await apriDb();
  const transazione = db.transaction(nomeArchivio, modalita);
  const fine = new Promise((risolvi, rifiuta) => {
    transazione.oncomplete = risolvi;
    transazione.onerror = () => rifiuta(transazione.error);
    transazione.onabort = () => rifiuta(transazione.error);
  });
  const risultato = await attendi(azione(transazione.objectStore(nomeArchivio)));
  await fine;
  return risultato;
}


/* ---------- Funzioni generiche (valgono per ogni archivio) ---------- */

/** Restituisce tutti gli oggetti di un archivio. */
export function leggiTutti(nomeArchivio) {
  return operazione(nomeArchivio, 'readonly', (a) => a.getAll());
}

/** Restituisce un oggetto dato il suo id (o undefined se non esiste). */
export function leggi(nomeArchivio, id) {
  return operazione(nomeArchivio, 'readonly', (a) => a.get(id));
}

/** Salva un oggetto (lo crea o lo sovrascrive). Restituisce il suo id. */
export function salva(nomeArchivio, oggetto) {
  return operazione(nomeArchivio, 'readwrite', (a) => a.put(oggetto));
}

/**
 * Salva più oggetti in un colpo solo: o tutti, o nessuno.
 * Serve quando salvarne solo una parte farebbe danni.
 * @param {[string, Object][]} coppie  es. [['spese', {...}], ['ricorrenze', {...}]]
 * @param {[string, number][]} daEliminare        es. [['allegati', 7]]
 */
export async function salvaInsieme(coppie, daEliminare = []) {
  const db = await apriDb();
  const transazione = db.transaction([...new Set([...coppie, ...daEliminare].map(([nome]) => nome))], 'readwrite');
  const fine = new Promise((risolvi, rifiuta) => {
    transazione.oncomplete = risolvi;
    transazione.onerror = () => rifiuta(transazione.error);
    transazione.onabort = () => rifiuta(transazione.error);
  });
  for (const [nome, oggetto] of coppie) transazione.objectStore(nome).put(oggetto);
  for (const [nome, id] of daEliminare) transazione.objectStore(nome).delete(id);
  await fine;
}

/**
 * Salva un movimento con tutto quello che lo riguarda, in un colpo
 * solo: se qualcosa non riesce (es. memoria piena) resta tutto com'era.
 * @param {Object} spesa
 * @param {Object|null} opzioni.allegatoNuovo      da salvare e collegare
 * @param {number|null} opzioni.allegatoDaTogliere id di quello sostituito
 * @param {Object|null} opzioni.ricorrenza         già spostata in avanti
 */
export async function salvaMovimento(spesa, { allegatoNuovo, allegatoDaTogliere, ricorrenza } = {}) {
  const db = await apriDb();
  const transazione = db.transaction(['spese', 'allegati', 'ricorrenze'], 'readwrite');
  const fine = new Promise((risolvi, rifiuta) => {
    transazione.oncomplete = risolvi;
    transazione.onerror = () => rifiuta(transazione.error);
    transazione.onabort = () => rifiuta(transazione.error);
  });
  const spese = transazione.objectStore('spese');
  const allegati = transazione.objectStore('allegati');
  if (allegatoNuovo) {
    // L'id dell'allegato lo assegna il database: solo dopo salviamo la spesa
    const richiesta = allegati.add(allegatoNuovo);
    richiesta.onsuccess = () => spese.put({ ...spesa, allegatoId: richiesta.result });
  } else {
    spese.put(spesa);
  }
  if (allegatoDaTogliere) allegati.delete(allegatoDaTogliere);
  if (ricorrenza) transazione.objectStore('ricorrenze').put(ricorrenza);
  await fine;
}

/** Elimina un oggetto dato il suo id. */
export function elimina(nomeArchivio, id) {
  return operazione(nomeArchivio, 'readwrite', (a) => a.delete(id));
}


/* ---------- Funzioni specifiche per le spese ---------- */

/**
 * Spese comprese tra due date (incluse), in formato "AAAA-MM-GG".
 * Esempio: speseTraDate('2026-12-01', '2026-12-31')
 */
export function speseTraDate(dal, al) {
  return operazione('spese', 'readonly', (a) =>
    a.index('data').getAll(IDBKeyRange.bound(dal, al)));
}

/** Quante spese usano una certa categoria. */
export function contaSpesePerCategoria(categoriaId) {
  return operazione('spese', 'readonly', (a) =>
    a.index('categoriaId').count(categoriaId));
}

/** Tutte le spese di una categoria. */
export function spesePerCategoria(categoriaId) {
  return operazione('spese', 'readonly', (a) =>
    a.index('categoriaId').getAll(categoriaId));
}

/**
 * Le ultime N spese, dalla più recente.
 * Ordinate per data; a parità di data, l'ultima inserita prima.
 */
export async function ultimeSpese(quante) {
  const tutte = await leggiTutti('spese');
  tutte.sort(confrontaSpeseRecentiPrima);
  return tutte.slice(0, quante);
}

/** Regola di ordinamento: data più recente prima, poi id più alto. */
export function confrontaSpeseRecentiPrima(a, b) {
  if (a.data !== b.data) return a.data < b.data ? 1 : -1;
  return b.id - a.id;
}


/* ---------- Backup: lettura e sostituzione di tutto ---------- */

/** I nomi di tutti gli archivi del database. */
export const ARCHIVI = ['spese', 'categorie', 'ricorrenze', 'allegati', 'impostazioni'];

/**
 * Cancella TUTTI i dati e li sostituisce con quelli indicati.
 * Avviene in un'unica "transazione": se qualcosa va storto a
 * metà, il database torna com'era (non resta mezzo vuoto).
 * @param {Object} dati  es. { spese: [...], categorie: [...], ... }
 */
export async function sostituisciTutto(dati) {
  cancellaBozza(); // apparteneva ai dati di prima
  const db = await apriDb();
  const transazione = db.transaction(ARCHIVI, 'readwrite');
  const fine = new Promise((risolvi, rifiuta) => {
    transazione.oncomplete = risolvi;
    transazione.onerror = () => rifiuta(transazione.error);
    transazione.onabort = () => rifiuta(transazione.error || new Error('Operazione annullata'));
  });
  for (const nome of ARCHIVI) {
    const archivio = transazione.objectStore(nome);
    archivio.clear();
    for (const oggetto of dati[nome] || []) archivio.put(oggetto);
  }
  await fine;
}


/* ---------- Impostazioni ---------- */

export async function leggiImpostazione(chiave, valorePredefinito = null) {
  const voce = await leggi('impostazioni', chiave);
  return voce ? voce.valore : valorePredefinito;
}

export function salvaImpostazione(chiave, valore) {
  return salva('impostazioni', { chiave, valore });
}


/* ---------- Primo avvio ---------- */

/**
 * Da chiamare all'avvio dell'app.
 * La prima volta in assoluto inserisce le categorie di partenza.
 * Usiamo un'impostazione come "segnalino": se un giorno cancelli
 * tutte le categorie, l'app non te le rimette di nascosto.
 */
export async function preparaDatabase() {
  const giaFatto = await leggiImpostazione('categorie-iniziali-inserite', false);
  if (!giaFatto) {
    for (const categoria of CATEGORIE_INIZIALI) {
      await salva('categorie', categoria);
    }
    await salvaImpostazione('categorie-iniziali-inserite', true);
  }

  // Versione 2: categorie di entrate e investimenti.
  // Aggiunte in fondo all'elenco, una sola volta, saltando
  // quelle con un id già usato (non sovrascriviamo nulla).
  const entrateFatte = await leggiImpostazione('categorie-entrate-inserite', false);
  if (!entrateFatte) {
    const esistenti = await leggiTutti('categorie');
    let ordine = Math.max(0, ...esistenti.map((c) => c.ordine || 0));
    for (const categoria of CATEGORIE_ENTRATE_INVESTIMENTI) {
      if (esistenti.some((c) => c.id === categoria.id)) continue;
      ordine += 1;
      await salva('categorie', { ...categoria, ordine });
    }
    await salvaImpostazione('categorie-entrate-inserite', true);
  }
}
