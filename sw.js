/* ==========================================================
   SW.JS - il "Service Worker"
   ----------------------------------------------------------
   È un piccolo programma che il browser tiene attivo dietro
   l'app e che le permette di funzionare SENZA INTERNET:
   conserva una copia dei file dell'app (la "cache").

   Strategia:
   - File dell'app (HTML, CSS, JS): prima prova a scaricare la
     versione più recente; se non c'è rete usa la copia salvata.
     Così quando pubblichi una modifica l'app si aggiorna da sola.
   - Librerie pesanti (cartella lib/: lettura PDF e OCR):
     usa la copia salvata se c'è (non cambiano mai), altrimenti
     le scarica e le salva per la volta successiva.

   NB: questo file gestisce solo i FILE DELL'APP.
   I tuoi dati (spese, allegati) sono nel database, non qui.
   ========================================================== */

// Cambiando questo nome si forza la ricreazione della cache
const CACHE = 'gestione-spese-v3';

// Le librerie pesanti (11 MB) stanno a parte: così una nuova versione
// dell'app non costringe a riscaricarle
const CACHE_LIB = 'gestione-spese-lib-v1';

// File salvati subito alla prima apertura: il minimo per funzionare offline
const FILE_ESSENZIALI = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './lib/font/bricolage-grotesque.woff2',
  './icons/icona-192.png',
  './js/app.js',
  './js/tema.js',
  './js/icone.js',
  './js/db.js',
  './js/dati-iniziali.js',
  './js/utils.js',
  './js/componenti.js',
  './js/servizi/categorie.js',
  './js/servizi/allegati.js',
  './js/servizi/backup.js',
  './js/servizi/blocco.js',
  './js/servizi/ricorrenze.js',
  './js/servizi/calendario.js',
  './js/servizi/grafici.js',
  './js/servizi/bilancio.js',
  './js/servizi/budget.js',
  './js/servizi/aggiornamenti.js',
  './js/servizi/lettura.js',
  './js/servizi/analisi-testo.js',
  './js/schermate/home.js',
  './js/schermate/storico.js',
  './js/schermate/nuova.js',
  './js/schermate/riepiloghi.js',
  './js/schermate/altro.js',
  './js/schermate/categorie.js',
  './js/schermate/backup.js',
  './js/schermate/sicurezza.js',
  './js/schermate/ricorrenze.js',
  './js/schermate/ricorrenza.js',
  './js/schermate/budget.js',
];

// Quanto aspettare la rete prima di usare la copia salvata (ms)
const ATTESA_RETE = 3000;


/* ---------- Installazione: salva i file essenziali ---------- */
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(
        // 'reload' = scarica davvero, senza passare dalla memoria del browser
        FILE_ESSENZIALI.map((f) => new Request(f, { cache: 'reload' })),
      ))
      .then(() => self.skipWaiting()), // attiva subito la nuova versione
  );
});


/* ---------- Attivazione: elimina le cache vecchie ---------- */
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    conservaLibrerie()
      .then(() => caches.keys())
      .then((nomi) => Promise.all(nomi.filter((n) => n !== CACHE && n !== CACHE_LIB).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});


/** Sposta nella cache dedicata le librerie salvate dalle versioni precedenti. */
async function conservaLibrerie() {
  const nuova = await caches.open(CACHE_LIB);
  for (const nome of await caches.keys()) {
    if (nome === CACHE || nome === CACHE_LIB) continue;
    const vecchia = await caches.open(nome);
    for (const richiesta of await vecchia.keys()) {
      if (richiesta.url.includes('/lib/')) await nuova.put(richiesta, await vecchia.match(richiesta));
    }
  }
}


/* ---------- Ogni richiesta di file passa da qui ---------- */
self.addEventListener('fetch', (evento) => {
  const richiesta = evento.request;
  const url = new URL(richiesta.url);

  // Gestiamo solo le letture di file del nostro sito
  if (richiesta.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname.includes('/lib/')) {
    evento.respondWith(primaLaCache(richiesta));
  } else {
    evento.respondWith(primaLaRete(richiesta));
  }
});


/** Usa la copia salvata; se manca, scarica e salva. */
async function primaLaCache(richiesta) {
  const salvata = await caches.match(richiesta);
  if (salvata) return salvata;
  const risposta = await fetch(richiesta);
  if (risposta.ok) {
    const cache = await caches.open(CACHE_LIB);
    cache.put(richiesta, risposta.clone());
  }
  return risposta;
}


// Se la rete non risponde, per un po' non la aspettiamo più: altrimenti
// ogni file dell'app costerebbe altri 3 secondi di attesa
const PAUSA_RETE = 30_000;
let reteLentaFino = 0;

/** Prova la rete (con un limite di tempo); se fallisce usa la copia. */
async function primaLaRete(richiesta) {
  const cache = await caches.open(CACHE);
  try {
    if (Date.now() < reteLentaFino) throw new Error('rete lenta');
    const risposta = await Promise.race([
      fetch(richiesta),
      new Promise((_, rifiuta) => setTimeout(() => rifiuta(new Error('rete lenta')), ATTESA_RETE)),
    ]);
    if (risposta.ok) cache.put(richiesta, risposta.clone());
    return risposta;
  } catch {
    if (Date.now() >= reteLentaFino) reteLentaFino = Date.now() + PAUSA_RETE;
    const salvata = await cache.match(richiesta, { ignoreSearch: true })
      // Per la pagina principale, qualunque indirizzo → index.html
      || (richiesta.mode === 'navigate' && await cache.match('./index.html'));
    if (salvata) return salvata;
    // Mai salvato: ultimo tentativo in rete, senza limiti di tempo
    try { return await fetch(richiesta); } catch { /* siamo proprio offline */ }
    return new Response('Sei offline e questo file non è ancora salvato.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
