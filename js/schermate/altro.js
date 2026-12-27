/* ==========================================================
   SCHERMATA: ALTRO
   ----------------------------------------------------------
   Il menu delle impostazioni e delle funzioni meno usate.
   ========================================================== */

import { eInstallata } from '../servizi/aggiornamenti.js';
import { icona } from '../icone.js';

export const titolo = 'Altro';

const VOCI = [
  { icona: 'budget', nome: 'Budget mensile', link: '#/budget',
    descrizione: 'Quanto vuoi spendere, in tutto e per categoria' },
  { icona: 'ricorrenze', nome: 'Ricorrenze e scadenze', link: '#/ricorrenze',
    descrizione: 'Mutuo, bollette, stipendio… e avvisi nel Calendario' },
  { icona: 'spunta', nome: 'Controlla con la banca', link: '#/estratto',
    descrizione: 'Confronta l\'estratto conto e trova le spese che mancano' },
  { icona: 'categorie', nome: 'Categorie', link: '#/categorie',
    descrizione: 'Nomi, icone, colori e sottocategorie' },
  { icona: 'backup', nome: 'Backup ed esportazione', link: '#/backup',
    descrizione: 'Salva su iCloud Drive, ripristina, esporta per Excel' },
  { icona: 'blocco', nome: 'Codice di blocco', link: '#/sicurezza',
    descrizione: 'Chiedi un codice all\'apertura dell\'app' },
];

const TEMI = [['auto', 'Automatico'], ['chiaro', 'Chiaro'], ['scuro', 'Scuro']];

export function disegna(contenitore) {
  contenitore.innerHTML = `
    <nav class="scheda menu" aria-label="Impostazioni">
      ${VOCI.map((voce) => `
        <a class="voce-menu" href="${voce.link}">
          ${icona(voce.icona)}
          <span class="testi"><strong>${voce.nome}</strong><small>${voce.descrizione}</small></span>
          ${icona('avanti')}
        </a>`).join('')}
    </nav>

    <section class="scheda">
      <h2>Aspetto</h2>
      <div class="linguette" role="group" aria-label="Tema">
        ${TEMI.map(([id, nome]) => `
          <button type="button" data-tema="${id}" aria-pressed="${window.tema.leggi() === id}">${nome}</button>`).join('')}
      </div>
    </section>

    ${eInstallata() ? '' : `
      <section class="scheda">
        <h2>Installa sull'iPhone</h2>
        <p class="aiuto">In Safari tocca <strong>Condividi</strong> (il quadrato con la freccia),
          poi <strong>Aggiungi alla schermata Home</strong>. Da quel momento apri l'app dall'icona.</p>
        <p class="aiuto"><strong>Hai già inserito dei movimenti qui?</strong> L'app installata può partire vuota:
          fai prima un <a href="#/backup">backup</a>, poi ripristinalo nell'app installata.</p>
      </section>`}

    <p class="aiuto centrato">I dati restano su questo dispositivo.</p>
  `;

  contenitore.onclick = (evento) => {
    const scelta = evento.target.closest('button[data-tema]')?.dataset.tema;
    if (!scelta) return;
    window.tema.imposta(scelta);
    contenitore.querySelectorAll('button[data-tema]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.tema === scelta));
    });
  };
}
