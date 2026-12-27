/* ==========================================================
   APP.JS - avvio e navigazione
   ----------------------------------------------------------
   Compito di questo file:
   1. preparare il database al primo avvio;
   2. capire quale schermata mostrare guardando l'indirizzo
      (la parte dopo il "#", per esempio  #/storico );
   3. chiedere a quella schermata di "disegnarsi" nel riquadro
      <main id="contenuto">;
   4. evidenziare il pulsante giusto nella barra in basso.

   L'indirizzo può contenere anche dei "parametri", per esempio
   #/nuova?id=5  significa "apri il modulo sulla spesa numero 5".
   ========================================================== */

import { preparaDatabase } from './db.js';
import { proteggi, mostraAvviso, oggi, tornaIndietro } from './utils.js';
import { preparaBlocco, chiediSblocco, attivaRibloccoAutomatico } from './servizi/blocco.js';
import { creaSpeseAutomatiche } from './servizi/ricorrenze.js';
import { attivaModalitaOffline, cercaAggiornamenti } from './servizi/aggiornamenti.js';

// Ogni schermata vive in un file separato dentro js/schermate/
import * as home from './schermate/home.js';
import * as storico from './schermate/storico.js';
import * as nuova from './schermate/nuova.js';
import * as riepiloghi from './schermate/riepiloghi.js';
import * as altro from './schermate/altro.js';
import * as categorie from './schermate/categorie.js';
import * as backup from './schermate/backup.js';
import * as sicurezza from './schermate/sicurezza.js';
import * as ricorrenze from './schermate/ricorrenze.js';
import * as ricorrenza from './schermate/ricorrenza.js';
import * as budget from './schermate/budget.js';
import * as estratto from './schermate/estratto.js';

// Elenco delle schermate: nome nell'indirizzo → file corrispondente
const SCHERMATE = {
  home,
  storico,
  nuova,
  riepiloghi,
  altro,
  categorie,
  backup,
  sicurezza,
  ricorrenze,
  ricorrenza,
  budget,
  estratto,
};

// Schermata mostrata se l'indirizzo è vuoto o sconosciuto
const SCHERMATA_PREDEFINITA = 'home';

// Riferimenti agli elementi della pagina che useremo spesso
const contenuto = document.getElementById('contenuto');
const titolo = document.getElementById('titolo-schermata');
const pulsanteIndietro = document.getElementById('indietro');
const linkNavigazione = document.querySelectorAll('.barra-nav a');


/**
 * Legge l'indirizzo attuale.
 * Esempio: "#/nuova?id=5" → { nome: 'nuova', parametri: {id: '5'} }
 */
function leggiIndirizzo() {
  const [percorso, ricerca = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const nome = Object.hasOwn(SCHERMATE, percorso) ? percorso : SCHERMATA_PREDEFINITA;
  const parametri = Object.fromEntries(new URLSearchParams(ricerca));
  return { nome, parametri };
}


/* ---------- Posizione di scorrimento ----------
   Ogni schermata visitata riceve un numero ("passo"), scritto nella
   cronologia del browser. Tornando indietro ritroviamo il numero, e
   con lui il punto dell'elenco in cui eri rimasto. */
const posizioni = new Map();
let passoAttuale = 0;

/** Restituisce a che altezza va mostrata la schermata in arrivo. */
function aggiornaCronologia() {
  posizioni.set(passoAttuale, window.scrollY);
  const visitata = history.state?.passo;
  if (visitata !== undefined) {
    passoAttuale = visitata;
    return posizioni.get(visitata) || 0;
  }
  passoAttuale += 1;
  posizioni.delete(passoAttuale);
  history.replaceState({ passo: passoAttuale }, '');
  return 0;
}


let numeroDisegno = 0; // per ignorare i disegni superati da uno più recente

/**
 * Mostra la schermata indicata dall'indirizzo attuale.
 * Viene chiamata all'avvio e ogni volta che l'indirizzo cambia.
 */
async function mostraSchermata(altezza = 0, { spostaFuoco = false } = {}) {
  numeroDisegno += 1;
  const mioNumero = numeroDisegno;
  const { nome, parametri } = leggiIndirizzo();
  const schermata = SCHERMATE[nome];

  // 1. Disegna la schermata in un riquadro nuovo, ancora fuori dalla
  //    pagina: così non si vede mai a metà, e quello che la schermata
  //    precedente stava ancora facendo non può più interferire.
  const pagina = document.createElement('div');
  pagina.className = `pagina pagina-${nome}`;

  // Una schermata può avere un titolo che dipende dai parametri
  // (es. "Modifica" invece di "Nuova spesa").
  const testoTitolo = typeof schermata.titolo === 'function'
    ? schermata.titolo(parametri)
    : schermata.titolo;
  titolo.textContent = testoTitolo;
  document.title = `${testoTitolo} · Gestione Spese`;

  try {
    await schermata.disegna(pagina, parametri);
  } catch (errore) {
    // Se qualcosa va storto lo mostriamo, invece di una pagina bianca
    console.error(errore);
    pagina.innerHTML = `
      <div class="scheda">
        <h2>Si è verificato un errore</h2>
        <p>${proteggi(errore.message)}</p>
      </div>`;
  }
  if (mioNumero !== numeroDisegno) return; // nel frattempo hai cambiato schermata
  contenuto.replaceChildren(pagina);

  // 2. Evidenzia il pulsante giusto nella barra di navigazione.
  //    Le schermate "secondarie" (es. Categorie) indicano con
  //    "sezione" quale pulsante accendere (es. 'altro').
  const sezione = schermata.sezione || nome;
  linkNavigazione.forEach((link) => {
    const attiva = link.dataset.schermata === sezione;
    link.classList.toggle('attiva', attiva);
    if (attiva) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  // 3. Freccia "indietro", solo nelle schermate secondarie
  const indietro = typeof schermata.indietro === 'function'
    ? schermata.indietro(parametri)
    : schermata.indietro;
  pulsanteIndietro.hidden = !indietro;
  pulsanteIndietro.onclick = () => tornaIndietro(indietro);

  // 4. In cima alla pagina, o dove eri rimasto se sei tornato indietro
  window.scrollTo(0, altezza);

  // 5. Chi usa la tastiera o un lettore di schermo riparte dal titolo
  if (spostaFuoco) titolo.focus({ preventScroll: true });
}


/* ---------- Spese automatiche ---------- */

let ultimoControllo = '';

/** Registra le spese ricorrenti automatiche arrivate a scadenza (es. il mutuo). */
async function controllaRicorrenze() {
  ultimoControllo = oggi();
  try {
    const create = await creaSpeseAutomatiche();
    if (create) mostraAvviso(create === 1 ? 'Aggiunta 1 voce ricorrente' : `Aggiunte ${create} voci ricorrenti`);
  } catch (errore) {
    console.error('Errore nelle spese automatiche', errore);
  }
}

/**
 * Sul telefono l'app può restare aperta per giorni senza mai
 * "riavviarsi": quando torna visibile in un giorno nuovo
 * ricontrolliamo le scadenze e aggiorniamo la schermata
 * (ma non i moduli: perderesti quello che stavi scrivendo).
 */
async function alRitorno() {
  if (document.visibilityState !== 'visible' || ultimoControllo === oggi()) return;
  cercaAggiornamenti();
  await controllaRicorrenze();
  if (['home', 'storico', 'riepiloghi', 'ricorrenze'].includes(leggiIndirizzo().nome)) mostraSchermata();
}


/* ---------- Scorciatoie da tastiera (computer) ---------- */

function scorciatoie(evento) {
  if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
  if (evento.target.closest('input, textarea, select, dialog')) return;
  if (evento.key === 'n') { evento.preventDefault(); location.hash = '#/nuova'; }
  if (evento.key === '/') { evento.preventDefault(); location.hash = '#/storico?cerca=1'; }
}


/**
 * Chiede al browser di NON cancellare mai i dati dell'app
 * per fare spazio (importante soprattutto su iPhone).
 */
async function chiediMemoriaPersistente() {
  if (navigator.storage && navigator.storage.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // Se il browser non lo concede, l'app funziona lo stesso
    }
  }
}


/** Avvio dell'app */
async function avvia() {
  window.appAvviata = true; // tutti i file sono arrivati (vedi index.html)
  try {
    await preparaDatabase();
  } catch (errore) {
    console.error(errore);
    contenuto.innerHTML = `
      <div class="scheda">
        <h2>Impossibile aprire il database</h2>
        <p>${proteggi(errore.message)}</p>
        <p>Se stai usando la navigazione privata, prova ad aprire l'app normalmente.</p>
      </div>`;
    return;
  }

  // Funzionamento offline e installazione come app
  attivaModalitaOffline();
  chiediMemoriaPersistente();

  // Codice di blocco: niente dati visibili prima dello sblocco
  await preparaBlocco();
  await chiediSblocco();
  attivaRibloccoAutomatico();

  await controllaRicorrenze();
  document.addEventListener('visibilitychange', alRitorno);

  // Quando l'indirizzo cambia (tocco su un pulsante o tasto "indietro")
  history.scrollRestoration = 'manual';
  passoAttuale = history.state?.passo || 0;
  history.replaceState({ passo: passoAttuale }, '');
  window.addEventListener('hashchange', () => mostraSchermata(aggiornaCronologia(), { spostaFuoco: true }));
  document.addEventListener('keydown', scorciatoie);
  // Un "Annulla" ha rimesso a posto dei dati: aggiorniamo quello che si vede
  window.addEventListener('dati-cambiati', (evento) => {
    if (['nuova', 'ricorrenza'].includes(leggiIndirizzo().nome)) return;
    // Con un'altezza indicata stiamo aprendo un'altra schermata (vedi utils.js)
    mostraSchermata(evento.detail?.altezza ?? window.scrollY, { spostaFuoco: Boolean(evento.detail) });
  });
  await mostraSchermata();
}

avvia();
