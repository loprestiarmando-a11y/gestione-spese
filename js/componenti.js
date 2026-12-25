/* ==========================================================
   COMPONENTI - pezzi di interfaccia riusati in più schermate
   ========================================================== */

import { descriviCategoria } from './servizi/categorie.js';
import { tipoDi } from './dati-iniziali.js';
import { formattaEuro, formattaDataBreve, proteggi } from './utils.js';
import { icona } from './icone.js';

/**
 * L'importo con il segno giusto: le entrate in verde con il "+",
 * gli investimenti in viola, le spese normali.
 */
export function importoConSegno(movimento) {
  const tipo = tipoDi(movimento);
  if (tipo === 'entrata') return `<span class="importo-entrata">+${formattaEuro(movimento.importo)}</span>`;
  if (tipo === 'investimento') return `<span class="importo-investimento">${formattaEuro(movimento.importo)}</span>`;
  return formattaEuro(movimento.importo);
}

/** L'emoji della categoria dentro un quadratino del suo colore. */
export function bollo(categoria, riserva = '❔') {
  return `<span class="bollo" style="--tinta:${proteggi(categoria?.colore || '#888888')}"
    aria-hidden="true">${proteggi(categoria?.icona || riserva)}</span>`;
}

/**
 * Una riga dell'elenco movimenti (toccandola si apre la modifica).
 * Usata nella Home e nello Storico (che mostra già il giorno
 * sopra le righe, quindi lì la data si toglie).
 */
export function rigaSpesa(spesa, categoria, { conData = true } = {}) {
  const titoloRiga = spesa.descrizione || spesa.fornitore || categoria?.nome || 'Spesa';
  const nomeCategoria = descriviCategoria(categoria, spesa.sottocategoriaId);
  return `
    <li>
      <a href="#/nuova?id=${spesa.id}" class="riga-spesa">
        ${bollo(categoria)}
        <span class="testi">
          <span class="titolo">${proteggi(titoloRiga)}</span>
          <span class="dettaglio">${conData ? `${formattaDataBreve(spesa.data)} · ` : ''}${proteggi(nomeCategoria)}</span>
        </span>
        ${spesa.allegatoId ? `<span class="segno-allegato" title="Con allegato">${icona('allegato')}</span>` : ''}
        <span class="importo">${importoConSegno(spesa)}</span>
      </a>
    </li>`;
}


/* ---------- Finestre ----------
   Usiamo <dialog>, l'elemento del browser fatto apposta: tiene
   il cursore dentro la finestra, si chiude con Esc e blocca
   quello che c'è sotto. */

/**
 * Finestra sopra l'app. Restituisce l'elemento creato;
 * per chiuderla: elemento.close()
 */
export function apriFinestra(html, { chiudibile = true } = {}) {
  const finestra = document.createElement('dialog');
  finestra.className = 'finestra';
  finestra.innerHTML = `
    ${chiudibile ? `<button type="button" class="pulsante-icona finestra-chiudi" aria-label="Chiudi">${icona('chiudi')}</button>` : ''}
    ${html}`;
  finestra.addEventListener('close', () => finestra.remove());
  if (chiudibile) {
    finestra.querySelector('.finestra-chiudi').addEventListener('click', () => finestra.close());
    // Tocco fuori dal riquadro = chiudi
    finestra.addEventListener('click', (e) => { if (e.target === finestra) finestra.close(); });
  } else {
    finestra.addEventListener('cancel', (e) => e.preventDefault());
  }
  document.body.appendChild(finestra);
  finestra.showModal();
  return finestra;
}

/**
 * Finestra con un piccolo modulo. Aspetta la risposta e la
 * restituisce come oggetto { nomeCampo: valore }, oppure null
 * se l'utente annulla.
 * @param {string} opzioni.corpo  HTML dei campi (testi già "protetti")
 * @param {string|null} opzioni.annulla  null = nessun pulsante Annulla
 */
export function apriModulo({ titolo, corpo = '', conferma = 'Salva', annulla = 'Annulla', pericolo = false }) {
  return new Promise((risolvi) => {
    let risposta = null;
    const finestra = apriFinestra(`
      <form class="modulo">
        <h2 class="finestra-titolo">${proteggi(titolo)}</h2>
        ${corpo}
        <div class="riga-pulsanti finestra-azioni">
          ${annulla ? `<button type="button" class="pulsante" data-annulla>${proteggi(annulla)}</button>` : ''}
          <button type="submit" class="pulsante ${pericolo ? 'pulsante-pericolo-pieno' : 'pulsante-pieno'}">${proteggi(conferma)}</button>
        </div>
      </form>`);
    finestra.querySelector('[data-annulla]')?.addEventListener('click', () => finestra.close());
    finestra.querySelector('form').addEventListener('submit', (evento) => {
      evento.preventDefault();
      risposta = Object.fromEntries(new FormData(evento.target));
      finestra.close();
    });
    finestra.addEventListener('close', () => risolvi(risposta));
    // Il cursore va nel primo campo, o sul pulsante di conferma se non ce ne sono
    (finestra.querySelector('input:not([type=radio]), textarea')
      || finestra.querySelector(pericolo ? '[data-annulla]' : '[type=submit]'))?.focus();
  });
}

/** Trasforma gli "a capo" di un messaggio in paragrafi. */
function paragrafi(testo) {
  return testo.split('\n').filter(Boolean).map((r) => `<p>${proteggi(r)}</p>`).join('');
}

/** Domanda sì/no. Restituisce true se confermi. */
export async function chiediConferma({ titolo, testo = '', conferma = 'Conferma', pericolo = false }) {
  return (await apriModulo({ titolo, corpo: paragrafi(testo), conferma, pericolo })) !== null;
}

/** Messaggio con il solo pulsante "Ho capito". */
export async function informa(titolo, testo = '') {
  await apriModulo({ titolo, corpo: paragrafi(testo), conferma: 'Ho capito', annulla: null });
}

/** Chiede un testo. Restituisce null se annulli o lasci vuoto. */
export async function chiediTesto({ titolo, testo = '', etichetta, valore = '', conferma, pericolo, tipo = 'text' }) {
  const risposta = await apriModulo({
    titolo,
    conferma,
    pericolo,
    corpo: `${paragrafi(testo)}
      <label class="campo"><span>${proteggi(etichetta)}</span>
        <input name="testo" type="${tipo}" ${tipo === 'password' ? 'inputmode="numeric"' : ''}
               autocomplete="off" required value="${proteggi(valore)}"></label>`,
  });
  return risposta?.testo.trim() || null;
}
