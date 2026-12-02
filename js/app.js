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
import { proteggi, mostraAvviso } from './utils.js';
import { chiediSblocco, attivaRibloccoAutomatico } from './servizi/blocco.js';
import { creaSpeseAutomatiche } from './servizi/ricorrenze.js';
import { attivaModalitaOffline } from './servizi/aggiornamenti.js';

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
};

// Schermata mostrata se l'indirizzo è vuoto o sconosciuto
const SCHERMATA_PREDEFINITA = 'home';

// Riferimenti agli elementi della pagina che useremo spesso
const contenuto = document.getElementById('contenuto');
const titolo = document.getElementById('titolo-schermata');
const linkNavigazione = document.querySelectorAll('.barra-nav a');


/**
 * Legge l'indirizzo attuale.
 * Esempio: "#/nuova?id=5" → { nome: 'nuova', parametri: {id: '5'} }
 */
function leggiIndirizzo() {
  const [percorso, ricerca = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const nome = SCHERMATE[percorso] ? percorso : SCHERMATA_PREDEFINITA;
  const parametri = Object.fromEntries(new URLSearchParams(ricerca));
  return { nome, parametri };
}


/**
 * Mostra la schermata indicata dall'indirizzo attuale.
 * Viene chiamata all'avvio e ogni volta che l'indirizzo cambia.
 */
async function mostraSchermata() {
  const { nome, parametri } = leggiIndirizzo();
  const schermata = SCHERMATE[nome];

  // 1. Aggiorna il titolo in alto e quello della scheda del browser.
  //    Una schermata può avere un titolo che dipende dai parametri
  //    (es. "Modifica spesa" invece di "Nuova spesa").
  const testoTitolo = typeof schermata.titolo === 'function'
    ? schermata.titolo(parametri)
    : schermata.titolo;
  titolo.textContent = testoTitolo;
  document.title = `${testoTitolo} · Gestione Spese`;

  // 2. Evidenzia il pulsante giusto nella barra di navigazione.
  //    Le schermate "secondarie" (es. Categorie) indicano con
  //    "sezione" quale pulsante accendere (es. 'altro').
  const sezione = schermata.sezione || nome;
  linkNavigazione.forEach((link) => {
    link.classList.toggle('attiva', link.dataset.schermata === sezione);
  });

  // 3. Svuota il contenuto e fa disegnare la nuova schermata.
  //    Togliamo anche l'eventuale "ascoltatore di tocchi" lasciato
  //    dalla schermata precedente, così non reagisce più.
  contenuto.innerHTML = '';
  contenuto.onclick = null;
  contenuto.onchange = null;
  try {
    await schermata.disegna(contenuto, parametri);
  } catch (errore) {
    // Se qualcosa va storto lo mostriamo, invece di una pagina bianca
    console.error(errore);
    contenuto.innerHTML = `
      <div class="scheda">
        <h2>Si è verificato un errore</h2>
        <p>${proteggi(errore.message)}</p>
      </div>`;
  }

  // 4. Torna in cima alla pagina
  window.scrollTo(0, 0);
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
  await chiediSblocco();
  attivaRibloccoAutomatico();

  // Spese ricorrenti automatiche arrivate a scadenza (es. il mutuo)
  try {
    const create = await creaSpeseAutomatiche();
    if (create) mostraAvviso(`Aggiunte ${create} spes${create === 1 ? 'a' : 'e'} ricorrent${create === 1 ? 'e' : 'i'}`);
  } catch (errore) {
    console.error('Errore nelle spese automatiche', errore);
  }

  // Quando l'indirizzo cambia (tocco su un pulsante o tasto "indietro")
  window.addEventListener('hashchange', mostraSchermata);
  mostraSchermata();
}

avvia();
