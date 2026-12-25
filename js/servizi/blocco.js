/* ==========================================================
   SERVIZIO BLOCCO - il codice (PIN) per aprire l'app
   ----------------------------------------------------------
   COME FUNZIONA
   - Il PIN NON viene salvato: salviamo solo una sua "impronta"
     (hash) calcolata con PBKDF2, un metodo apposta lento da
     indovinare. Dall'impronta non si risale al PIN.
   - All'apertura l'app chiede il PIN prima di mostrare i dati.
   - Se lasci l'app in sottofondo per più di qualche minuto,
     al ritorno lo richiede.

   LIMITI (detti con onestà)
   - Protegge da chi prende in mano il telefono già sbloccato.
   - Non cifra il database: la protezione "vera" resta il blocco
     dell'iPhone con Face ID / codice.
   - Se dimentichi il PIN non c'è modo di recuperarlo: si
     cancellano i dati e si ripristina l'ultimo backup.
   ========================================================== */

import { leggiImpostazione, salvaImpostazione, sostituisciTutto } from '../db.js';
import { chiediTesto } from '../componenti.js';
import { icona } from '../icone.js';

const ITERAZIONI = 150_000;           // più alto = più lento da indovinare
const TENTATIVI_PRIMA_DI_ATTESA = 5;
const SECONDI_ATTESA = 30;
export const MINUTI_RIBLOCCO_PREDEFINITI = 2;

let bloccoAperto = false;  // evita di mostrare due blocchi insieme
let nascostaAlle = null;   // quando l'app è andata in sottofondo

// Copie in memoria: quando l'app va in sottofondo l'iPhone la ferma
// subito, non c'è il tempo di andare a leggere il database
let pinAttivo = false;
let minutiAttesa = MINUTI_RIBLOCCO_PREDEFINITI;


/* ---------- Calcolo dell'impronta ---------- */

function inEsadecimale(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function calcolaImpronta(pin, sale) {
  const chiave = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'],
  );
  const bit = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(sale), iterations: ITERAZIONI, hash: 'SHA-256' },
    chiave, 256,
  );
  return inEsadecimale(bit);
}


/* ---------- Impostare, verificare, togliere ---------- */

export async function pinImpostato() {
  return Boolean(await leggiImpostazione('pin'));
}

/** Il PIN deve essere di 4-8 cifre. */
export function pinValido(pin) {
  return /^\d{4,8}$/.test(pin);
}

export async function impostaPin(pin) {
  const sale = inEsadecimale(crypto.getRandomValues(new Uint8Array(16)));
  await salvaImpostazione('pin', { sale, impronta: await calcolaImpronta(pin, sale) });
  pinAttivo = true;
}

export async function verificaPin(pin) {
  const salvato = await leggiImpostazione('pin');
  if (!salvato) return true;
  return (await calcolaImpronta(pin, salvato.sale)) === salvato.impronta;
}

export async function rimuoviPin() {
  await salvaImpostazione('pin', null);
  pinAttivo = false;
}

export async function minutiRiblocco() {
  return leggiImpostazione('minuti-riblocco', MINUTI_RIBLOCCO_PREDEFINITI);
}

export async function impostaMinutiRiblocco(minuti) {
  await salvaImpostazione('minuti-riblocco', minuti);
  minutiAttesa = minuti;
}

/** Da chiamare una volta all'avvio, prima di mostrare qualsiasi dato. */
export async function preparaBlocco() {
  pinAttivo = await pinImpostato();
  minutiAttesa = await minutiRiblocco();
}


/* ---------- Tentativi sbagliati ---------- */

function leggiErrori() {
  try {
    const salvati = JSON.parse(localStorage.getItem('errori-pin'));
    // Se l'orologio è stato spostato, mai più dell'attesa prevista
    if (salvati) return { ...salvati, finoA: Math.min(salvati.finoA, Date.now() + SECONDI_ATTESA * 1000) };
  } catch { /* memoria non disponibile */ }
  return { quanti: 0, finoA: 0 };
}

function scriviErrori(errori) {
  try {
    if (errori) localStorage.setItem('errori-pin', JSON.stringify(errori));
    else localStorage.removeItem('errori-pin');
  } catch { /* memoria non disponibile */ }
}


/* ---------- Schermata di blocco ---------- */

/**
 * Se c'è un PIN, copre l'app con la schermata di blocco e
 * aspetta il codice giusto. Se non c'è PIN, termina subito.
 */
export async function chiediSblocco() {
  if (bloccoAperto || !pinAttivo) return;
  bloccoAperto = true;

  const schermo = document.createElement('dialog');
  schermo.className = 'schermata-blocco';
  schermo.innerHTML = `
    <form class="riquadro-blocco" autocomplete="off">
      <div class="lucchetto">${icona('blocco')}</div>
      <h1>Gestione Spese</h1>
      <label for="pin-sblocco">Inserisci il codice</label>
      <input id="pin-sblocco" type="password" inputmode="numeric" pattern="[0-9]*"
             maxlength="8" autocomplete="one-time-code" required>
      <p class="errore" id="errore-pin" hidden></p>
      <button type="submit" class="pulsante pulsante-principale">Sblocca</button>
      <button type="button" class="pulsante-testo" id="pin-dimenticato">Ho dimenticato il codice</button>
    </form>`;
  document.body.appendChild(schermo);
  // showModal la mette sopra tutto, anche sopra altre finestre aperte.
  // Il tasto Esc non deve chiuderla: se succede, si riapre.
  schermo.addEventListener('cancel', (e) => e.preventDefault());
  schermo.addEventListener('close', () => { if (bloccoAperto) schermo.showModal(); });
  schermo.showModal();

  const campo = schermo.querySelector('#pin-sblocco');
  const errore = schermo.querySelector('#errore-pin');
  const pulsante = schermo.querySelector('button[type=submit]');
  setTimeout(() => campo.focus(), 100);

  /** Dopo troppi errori si aspetta, anche se l'app viene chiusa e riaperta. */
  function attendi() {
    const mancano = leggiErrori().finoA - Date.now();
    pulsante.disabled = mancano > 0;
    errore.hidden = mancano <= 0;
    if (mancano <= 0) return;
    errore.textContent = `Troppi tentativi: aspetta ${Math.ceil(mancano / 1000)} secondi.`;
    setTimeout(attendi, 1000);
  }
  attendi();

  await new Promise((sbloccato) => {
    schermo.querySelector('form').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      if (pulsante.disabled) return;
      pulsante.disabled = true;
      const corretto = await verificaPin(campo.value);
      campo.value = '';

      if (corretto) {
        scriviErrori(null);
        sbloccato();
        return;
      }

      const quanti = leggiErrori().quanti + 1;
      if (quanti >= TENTATIVI_PRIMA_DI_ATTESA) {
        scriviErrori({ quanti: 0, finoA: Date.now() + SECONDI_ATTESA * 1000 });
        attendi();
      } else {
        scriviErrori({ quanti, finoA: 0 });
        errore.hidden = false;
        errore.textContent = 'Codice errato';
        pulsante.disabled = false;
        campo.focus();
      }
    });

    schermo.querySelector('#pin-dimenticato').addEventListener('click', pinDimenticato);
  });

  bloccoAperto = false;
  schermo.close();
  schermo.remove();
}

/** Unica via d'uscita: cancellare i dati e ripristinare un backup. */
async function pinDimenticato() {
  const parola = await chiediTesto({
    titolo: 'Il codice non si può recuperare',
    testo: 'Puoi CANCELLARE TUTTI I DATI di questo dispositivo e poi ripristinare '
      + 'il tuo ultimo backup (Altro → Backup → Ripristina).',
    etichetta: 'Per confermare scrivi CANCELLA',
    conferma: 'Cancella tutto',
    pericolo: true,
  });
  if (parola !== 'CANCELLA') return;
  await sostituisciTutto({});
  location.reload();
}

/**
 * Ri-blocca l'app quando torna in primo piano dopo essere
 * rimasta in sottofondo più dei minuti impostati.
 */
export function attivaRibloccoAutomatico() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      nascostaAlle = Date.now();
      // Nasconde i dati nell'anteprima delle app aperte dell'iPhone
      document.body.classList.toggle('oscurata', pinAttivo);
      return;
    }
    const trascorsi = nascostaAlle === null ? 0 : (Date.now() - nascostaAlle) / 60_000;
    if (nascostaAlle !== null && trascorsi >= minutiAttesa) chiediSblocco();
    nascostaAlle = null;
    // Solo ora che il blocco (se serve) copre lo schermo togliamo la sfocatura
    document.body.classList.remove('oscurata');
  });
}
