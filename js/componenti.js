/* ==========================================================
   COMPONENTI - pezzi di interfaccia riusati in più schermate
   ========================================================== */

import { descriviCategoria } from './servizi/categorie.js';
import { formattaEuro, formattaData, proteggi } from './utils.js';

/**
 * Una riga dell'elenco spese (toccandola si apre la modifica).
 * Usata nella Home e nello Storico.
 */
export function rigaSpesa(spesa, categoria) {
  const titoloRiga = spesa.descrizione || spesa.fornitore || categoria?.nome || 'Spesa';
  return `
    <li>
      <a href="#/nuova?id=${spesa.id}" class="riga-spesa">
        <span class="icona" aria-hidden="true">${proteggi(categoria?.icona || '❔')}</span>
        <span class="testi">
          <span class="titolo">${proteggi(titoloRiga)}${spesa.allegatoId ? ' <span title="Con allegato">📎</span>' : ''}</span>
          <span class="dettaglio">
            ${formattaData(spesa.data)} · ${proteggi(descriviCategoria(categoria, spesa.sottocategoriaId))}
          </span>
        </span>
        <span class="importo">${formattaEuro(spesa.importo)}</span>
      </a>
    </li>`;
}

/**
 * Finestra a tutto schermo sopra l'app (per vedere una foto,
 * chiedere il PIN, mostrare l'avanzamento della lettura, ecc.).
 * Restituisce l'elemento creato; per chiuderla: elemento.remove()
 */
export function apriFinestra(html, { chiudibile = true } = {}) {
  const sfondo = document.createElement('div');
  sfondo.className = 'finestra-sfondo';
  sfondo.innerHTML = `
    <div class="finestra" role="dialog" aria-modal="true">
      ${chiudibile ? '<button type="button" class="finestra-chiudi" aria-label="Chiudi">✕</button>' : ''}
      ${html}
    </div>`;
  if (chiudibile) {
    sfondo.querySelector('.finestra-chiudi').addEventListener('click', () => sfondo.remove());
    // Tocco fuori dal riquadro = chiudi
    sfondo.addEventListener('click', (e) => { if (e.target === sfondo) sfondo.remove(); });
  }
  document.body.appendChild(sfondo);
  return sfondo;
}
