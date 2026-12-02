/* ==========================================================
   SERVIZIO AGGIORNAMENTI - attiva il funzionamento offline
   ----------------------------------------------------------
   Registra il Service Worker (sw.js). Funziona solo se l'app
   è aperta da "https://..." oppure da "http://localhost".
   ========================================================== */

export function attivaModalitaOffline() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch((errore) => {
    // Non è grave: l'app funziona lo stesso, ma non offline
    console.warn('Service worker non registrato:', errore);
  });
}

/** Vero se l'app è aperta come app installata (icona nella Home). */
export function eInstallata() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true; // vecchi iPhone
}
