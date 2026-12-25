/* ==========================================================
   SERVIZIO BOZZA - il movimento lasciato a metà
   ----------------------------------------------------------
   Mentre compili il modulo, l'app ne tiene una copia. Se esci
   senza salvare (o se l'iPhone chiude l'app mentre usi la
   fotocamera), riaprendo lo stesso modulo la ritrovi.
   C'è una sola bozza, dura un giorno e resta sul dispositivo.
   ========================================================== */

const CHIAVE = 'bozza';
const DURATA = 24 * 60 * 60 * 1000;

/** La bozza del modulo aperto a quell'indirizzo, oppure null. */
export function leggiBozza(indirizzo) {
  try {
    const bozza = JSON.parse(localStorage.getItem(CHIAVE));
    return bozza?.indirizzo === indirizzo && Date.now() - bozza.salvataAlle < DURATA ? bozza.modulo : null;
  } catch {
    return null; // memoria non disponibile o contenuto illeggibile
  }
}

export function salvaBozza(indirizzo, modulo) {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify({ indirizzo, salvataAlle: Date.now(), modulo }));
  } catch {
    // Senza bozza l'app funziona lo stesso
  }
}

/** Butta la bozza; con un indirizzo, solo se è di quel modulo. */
export function cancellaBozza(indirizzo) {
  try {
    if (!indirizzo || leggiBozza(indirizzo)) localStorage.removeItem(CHIAVE);
  } catch {
    // niente da cancellare
  }
}
