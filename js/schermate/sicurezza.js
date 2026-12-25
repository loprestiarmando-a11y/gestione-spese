/* ==========================================================
   SCHERMATA: CODICE DI BLOCCO   (Altro → Codice di blocco)
   ========================================================== */

import {
  pinImpostato, pinValido, impostaPin, verificaPin, rimuoviPin,
  minutiRiblocco, impostaMinutiRiblocco,
} from '../servizi/blocco.js';
import { chiediTesto } from '../componenti.js';
import { mostraAvviso } from '../utils.js';

export const titolo = 'Codice di blocco';
export const sezione = 'altro';
export const indietro = '#/altro';

const SCELTE_MINUTI = [
  [0, 'Subito'], [1, 'Dopo 1 minuto'], [2, 'Dopo 2 minuti'],
  [5, 'Dopo 5 minuti'], [15, 'Dopo 15 minuti'],
];


export async function disegna(contenitore) {
  const attivo = await pinImpostato();
  const minuti = await minutiRiblocco();

  contenitore.innerHTML = `
    <section class="scheda">
      <h2>${attivo ? 'Il codice è attivo' : 'Nessun codice impostato'}</h2>
      <p class="aiuto">Il codice protegge l'app se qualcuno prende in mano il telefono già sbloccato.
        Il codice non viene salvato: l'app conserva solo una sua "impronta" cifrata.</p>
    </section>

    <form class="scheda modulo" id="modulo-pin" autocomplete="off">
      <h2>${attivo ? 'Cambia codice' : 'Imposta un codice'}</h2>
      ${attivo ? `
        <label class="campo"><span>Codice attuale</span>
          <input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" name="attuale" required></label>` : ''}
      <label class="campo"><span>Nuovo codice (da 4 a 8 cifre)</span>
        <input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" name="nuovo" required></label>
      <label class="campo"><span>Ripeti il nuovo codice</span>
        <input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" name="ripeti" required></label>
      <p class="errore" id="errore-pin" hidden></p>
      <button type="submit" class="pulsante pulsante-principale">Salva codice</button>
    </form>

    ${attivo ? `
      <section class="scheda modulo">
        <h2>Quando richiederlo</h2>
        <label class="campo"><span>Se l'app resta in sottofondo, richiedi il codice:</span>
          <select id="minuti">
            ${SCELTE_MINUTI.map(([v, t]) => `<option value="${v}" ${v === minuti ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </label>
      </section>

      <section class="scheda">
        <h2>Togli il codice</h2>
        <button type="button" class="pulsante pulsante-pericolo largo" id="rimuovi">Rimuovi codice</button>
      </section>` : ''}

    <p class="aiuto">Se dimentichi il codice non si può recuperare: dovrai cancellare i dati
      e ripristinare l'ultimo backup. Fai backup regolari!</p>
  `;

  const modulo = contenitore.querySelector('#modulo-pin');
  const errore = contenitore.querySelector('#errore-pin');

  modulo.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const { attuale, nuovo, ripeti } = modulo.elements;
    const mostraErrore = (testo) => { errore.textContent = testo; errore.hidden = false; };

    if (attivo && !(await verificaPin(attuale.value))) return mostraErrore('Il codice attuale non è corretto');
    if (!pinValido(nuovo.value)) return mostraErrore('Il codice deve avere da 4 a 8 cifre');
    if (nuovo.value !== ripeti.value) return mostraErrore('I due codici non coincidono');

    await impostaPin(nuovo.value);
    mostraAvviso('Codice salvato');
    await disegna(contenitore);
    return undefined;
  });

  if (attivo) {
    contenitore.querySelector('#minuti').addEventListener('change', async (e) => {
      await impostaMinutiRiblocco(Number(e.target.value));
      mostraAvviso('Impostazione salvata');
    });

    contenitore.querySelector('#rimuovi').addEventListener('click', async () => {
      const codice = await chiediTesto({
        titolo: 'Togliere il codice?', etichetta: 'Codice attuale', tipo: 'password', conferma: 'Togli', pericolo: true,
      });
      if (codice === null) return;
      if (!(await verificaPin(codice))) {
        mostraAvviso('Codice errato');
        return;
      }
      await rimuoviPin();
      mostraAvviso('Codice rimosso');
      await disegna(contenitore);
    });
  }
}
