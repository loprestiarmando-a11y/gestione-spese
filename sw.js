/* ==========================================================
   SW.JS - il "Service Worker"
   ----------------------------------------------------------
   È un piccolo programma che il browser tiene attivo dietro
   l'app e che le permette di funzionare SENZA INTERNET:
   conserva una copia dei file dell'app (la "cache").

   COME SI AGGIORNA L'APP
   I file vengono sempre presi dalla copia salvata, TUTTI dalla
   stessa: mescolare file vecchi e nuovi bloccherebbe l'app.
   Intanto, a ogni apertura, si controlla se online è cambiato
   qualcosa. Se sì, si prepara di nascosto una copia nuova e
   completa, che entra in uso alla prossima apertura (o subito,
   toccando "Aggiorna"). Se un solo file non arriva, non cambia
   niente e si riprova la volta dopo.

   Quindi per pubblicare basta "git push": non c'è nessun numero
   di versione da cambiare. Solo se AGGIUNGI un file va scritto
   nell'elenco qui sotto (la prova in test/ controlla che ci sia).

   NB: questo file gestisce solo i FILE DELL'APP.
   I tuoi dati (spese, allegati) sono nel database, non qui.
   ========================================================== */

// Tutto quello che serve per funzionare offline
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
  './js/servizi/bozza.js',
  './js/servizi/bilancio.js',
  './js/servizi/budget.js',
  './js/servizi/aggiornamenti.js',
  './js/servizi/estratto-conto.js',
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
  './js/schermate/estratto.js',
];

const PREFISSO = 'gestione-spese-app-';         // una cache per ogni versione
const CACHE_STATO = 'gestione-spese-stato';     // quale versione è in uso
const CACHE_LIB = 'gestione-spese-lib-v1';      // librerie pesanti (11 MB): non cambiano mai

// Mentre si modifica l'app sul PC si vuole vedere subito il risultato
const IN_SVILUPPO = self.location.hostname === 'localhost';


/* ---------- Quale copia è in uso ----------
   "attiva"   = quella usata adesso
   "prossima" = pronta, entra in uso alla prossima apertura */

async function leggiStato(nome) {
  const voce = await (await caches.open(CACHE_STATO)).match(`./stato-${nome}`);
  return voce ? voce.text() : null;
}

async function scriviStato(nome, valore) {
  const cache = await caches.open(CACHE_STATO);
  if (valore) await cache.put(`./stato-${nome}`, new Response(valore));
  else await cache.delete(`./stato-${nome}`);
}

/** Scarica tutti i file. Se ne manca anche uno solo, dà errore. */
function scaricaTutto() {
  return Promise.all(FILE_ESSENZIALI.map(async (percorso) => {
    // 'no-cache' = chiedi sempre al sito se il file è cambiato
    const risposta = await fetch(percorso, { cache: 'no-cache' });
    if (!risposta.ok) throw new Error(`${percorso}: ${risposta.status}`);
    return { percorso, risposta };
  }));
}

/** Salva i file scaricati in una cache nuova e la mette in attesa. */
async function preparaProssima(file) {
  const nome = PREFISSO + Date.now();
  const cache = await caches.open(nome);
  await Promise.all(file.map(async ({ percorso, risposta }) => {
    // Il sito dice al browser di tenersi i file per 10 minuti: subito dopo un
    // aggiornamento userebbe ancora qualcuno di quelli vecchi. Con "no-store"
    // li chiede sempre a noi.
    const copia = new Response(await risposta.blob(), {
      headers: { 'Content-Type': risposta.headers.get('Content-Type') || '', 'Cache-Control': 'no-store' },
    });
    await cache.put(percorso, copia);
  }));
  await scriviStato('prossima', nome);
}

/** Mette in uso la copia in attesa e butta le altre. */
async function attivaProssima() {
  const prossima = await leggiStato('prossima');
  if (!prossima || !(await caches.has(prossima))) return;
  await scriviStato('attiva', prossima);
  await scriviStato('prossima', null);
  const daTenere = [prossima, CACHE_STATO, CACHE_LIB];
  for (const nome of await caches.keys()) {
    if (nome.startsWith('gestione-spese-') && !daTenere.includes(nome)) await caches.delete(nome);
  }
}


/* ---------- Installazione e attivazione ---------- */

self.addEventListener('install', (evento) => {
  evento.waitUntil(scaricaTutto().then(preparaProssima).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    await conservaLibrerie();
    await self.clients.claim();
    if (await leggiStato('attiva')) await avvisaPagine();
  })());
});

/** Sposta nella cache dedicata le librerie salvate dalle prime versioni dell'app. */
async function conservaLibrerie() {
  const nuova = await caches.open(CACHE_LIB);
  for (const nome of await caches.keys()) {
    if (!/^gestione-spese-v\d+$/.test(nome)) continue;
    const vecchia = await caches.open(nome);
    for (const richiesta of await vecchia.keys()) {
      if (richiesta.url.includes('/lib/')) await nuova.put(richiesta, await vecchia.match(richiesta));
    }
  }
}

async function avvisaPagine() {
  for (const pagina of await self.clients.matchAll()) pagina.postMessage('nuova-versione');
}


/* ---------- Ricerca di aggiornamenti (la chiede l'app all'avvio) ---------- */

let controlloInCorso = null;

self.addEventListener('message', (evento) => {
  if (evento.data !== 'controlla-aggiornamenti') return;
  controlloInCorso ||= controlla().catch(() => {}).finally(() => { controlloInCorso = null; });
  evento.waitUntil(controlloInCorso);
});

/** Vero se è cambiato questo stesso file: allora ci pensa la nuova installazione. */
async function nuovoServiceWorker() {
  await self.registration.update();
  return Boolean(self.registration.installing || self.registration.waiting);
}

async function controlla() {
  const inUso = await leggiStato('prossima') || await leggiStato('attiva');
  if (!inUso || await nuovoServiceWorker()) return;

  const cache = await caches.open(inUso);
  const file = await scaricaTutto();
  const cambiati = await Promise.all(file.map(async ({ percorso, risposta }) => {
    const salvata = await cache.match(percorso);
    if (!salvata) return true;
    const [a, b] = await Promise.all([salvata.arrayBuffer(), risposta.clone().arrayBuffer()]);
    const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
    return x.length !== y.length || x.some((byte, i) => byte !== y[i]);
  }));
  if (!cambiati.some(Boolean) || await nuovoServiceWorker()) return;
  await preparaProssima(file);
  await avvisaPagine();
}


/* ---------- Ogni richiesta di file passa da qui ---------- */

self.addEventListener('fetch', (evento) => {
  const richiesta = evento.request;
  const url = new URL(richiesta.url);

  // Gestiamo solo le letture di file del nostro sito
  if (richiesta.method !== 'GET' || url.origin !== self.location.origin) return;
  evento.respondWith(rispondi(richiesta, url));
});

async function rispondi(richiesta, url) {
  if (/\/lib\/(pdfjs|tesseract)\//.test(url.pathname)) return libreria(richiesta);

  // Si cambia versione solo qui, quando la pagina si apre da capo:
  // così tutti i file che chiederà dopo sono della stessa versione
  if (richiesta.mode === 'navigate') await attivaProssima();

  if (IN_SVILUPPO) {
    try { return await fetch(richiesta, { cache: 'no-cache' }); } catch { /* server spento */ }
  }

  const attiva = await leggiStato('attiva');
  if (attiva) {
    const cache = await caches.open(attiva);
    const salvata = await cache.match(richiesta, { ignoreSearch: true })
      // Per la pagina principale, qualunque indirizzo → index.html
      || (richiesta.mode === 'navigate' && await cache.match('./index.html'));
    if (salvata) return salvata;
  }
  try {
    return await fetch(richiesta);
  } catch {
    return new Response('Sei offline e questo file non è ancora salvato.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

/** Lettura PDF e OCR: usa la copia salvata; se manca, scarica e salva. */
async function libreria(richiesta) {
  const cache = await caches.open(CACHE_LIB);
  const salvata = await cache.match(richiesta);
  if (salvata) return salvata;
  const risposta = await fetch(richiesta);
  if (risposta.ok) await cache.put(richiesta, risposta.clone());
  return risposta;
}
