/* ==========================================================
   SERVIZIO AGGIORNAMENTI - attiva il funzionamento offline
   ----------------------------------------------------------
   Registra il Service Worker (sw.js). Funziona solo se l'app
   è aperta da "https://..." oppure da "http://localhost".
   ========================================================== */

import { mostraAvviso } from '../utils.js';

export async function attivaModalitaOffline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.addEventListener('message', (evento) => {
      if (evento.data !== 'nuova-versione') return;
      // Mai ricaricare da soli: potresti essere a metà di un inserimento
      mostraAvviso('Nuova versione pronta', { azione: 'Aggiorna', alTocco: () => location.reload() });
    });
    await navigator.serviceWorker.register('./sw.js');
    cercaAggiornamenti();
  } catch (errore) {
    // Non è grave: l'app funziona lo stesso, ma non offline
    console.warn('Service worker non registrato:', errore);
  }
}

/** Chiede al service worker di guardare se online c'è una versione nuova. */
export function cercaAggiornamenti() {
  navigator.serviceWorker?.controller?.postMessage('controlla-aggiornamenti');
}

/** Vero se l'app è aperta come app installata (icona nella Home). */
export function eInstallata() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true; // vecchi iPhone
}
