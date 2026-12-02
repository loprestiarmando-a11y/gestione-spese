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

const ITERAZIONI = 150_000;           // più alto = più lento da indovinare
const TENTATIVI_PRIMA_DI_ATTESA = 5;
const SECONDI_ATTESA = 30;
export const MINUTI_RIBLOCCO_PREDEFINITI = 2;

let bloccoAperto = false;  // evita di mostrare due blocchi insieme
let nascostaAlle = null;   // quando l'app è andata in sottofondo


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
}

export async function verificaPin(pin) {
  const salvato = await leggiImpostazione('pin');
  if (!salvato) return true;
  return (await calcolaImpronta(pin, salvato.sale)) === salvato.impronta;
}

export async function rimuoviPin() {
  await salvaImpostazione('pin', null);
}

export async function minutiRiblocco() {
  return leggiImpostazione('minuti-riblocco', MINUTI_RIBLOCCO_PREDEFINITI);
}


/* ---------- Schermata di blocco ---------- */

/**
 * Se c'è un PIN, copre l'app con la schermata di blocco e
 * aspetta il codice giusto. Se non c'è PIN, termina subito.
 */
export async function chiediSblocco() {
  if (bloccoAperto || !(await pinImpostato())) return;
  bloccoAperto = true;

  const schermo = document.createElement('div');
  schermo.className = 'schermata-blocco';
  schermo.innerHTML = `
    <form class="riquadro-blocco" autocomplete="off">
      <div class="lucchetto" aria-hidden="true">🔒</div>
      <h1>Gestione Spese</h1>
      <label for="pin-sblocco">Inserisci il codice</label>
      <input id="pin-sblocco" type="password" inputmode="numeric" pattern="[0-9]*"
             maxlength="8" autocomplete="one-time-code" required>
      <p class="errore" id="errore-pin" hidden></p>
      <button type="submit" class="pulsante pulsante-principale">Sblocca</button>
      <button type="button" class="pulsante-testo" id="pin-dimenticato">Ho dimenticato il codice</button>
    </form>`;
  document.body.appendChild(schermo);
  document.body.classList.add('bloccata');

  const campo = schermo.querySelector('#pin-sblocco');
  const errore = schermo.querySelector('#errore-pin');
  const pulsante = schermo.querySelector('button[type=submit]');
  setTimeout(() => campo.focus(), 100);

  let tentativiSbagliati = 0;

  await new Promise((sbloccato) => {
    schermo.querySelector('form').addEventListener('submit', async (evento) => {
      evento.preventDefault();
      pulsante.disabled = true;
      const corretto = await verificaPin(campo.value);
      campo.value = '';

      if (corretto) {
        sbloccato();
        return;
      }

      tentativiSbagliati += 1;
      errore.hidden = false;
      if (tentativiSbagliati >= TENTATIVI_PRIMA_DI_ATTESA) {
        errore.textContent = `Troppi tentativi: aspetta ${SECONDI_ATTESA} secondi.`;
        setTimeout(() => {
          tentativiSbagliati = 0;
          errore.hidden = true;
          pulsante.disabled = false;
        }, SECONDI_ATTESA * 1000);
      } else {
        errore.textContent = 'Codice errato';
        pulsante.disabled = false;
        campo.focus();
      }
    });

    schermo.querySelector('#pin-dimenticato').addEventListener('click', pinDimenticato);
  });

  schermo.remove();
  document.body.classList.remove('bloccata');
  bloccoAperto = false;
}

/** Unica via d'uscita: cancellare i dati e ripristinare un backup. */
async function pinDimenticato() {
  const messaggio = 'Il codice non si può recuperare.\n\n'
    + 'Puoi CANCELLARE TUTTI I DATI di questo dispositivo e poi ripristinare '
    + 'il tuo ultimo backup (Altro → Backup → Ripristina).\n\nVuoi cancellare tutto?';
  if (!confirm(messaggio)) return;
  if (prompt('Per confermare scrivi CANCELLA') !== 'CANCELLA') return;
  await sostituisciTutto({});
  location.reload();
}

/**
 * Ri-blocca l'app quando torna in primo piano dopo essere
 * rimasta in sottofondo più dei minuti impostati.
 */
export function attivaRibloccoAutomatico() {
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') {
      nascostaAlle = Date.now();
      // Nasconde i dati nell'anteprima delle app aperte dell'iPhone
      if (await pinImpostato()) document.body.classList.add('oscurata');
      return;
    }
    document.body.classList.remove('oscurata');
    if (nascostaAlle === null) return;
    const minuti = await minutiRiblocco();
    const trascorsi = (Date.now() - nascostaAlle) / 60_000;
    nascostaAlle = null;
    if (trascorsi >= minuti) await chiediSblocco();
  });
}
