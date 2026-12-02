/* ==========================================================
   SCHERMATA: ALTRO
   ----------------------------------------------------------
   Il menu delle impostazioni e delle funzioni meno usate.
   ========================================================== */

import { proteggi } from '../utils.js';
import { eInstallata } from '../servizi/aggiornamenti.js';

export const titolo = 'Altro';

const VOCI = [
  { icona: '🔁', nome: 'Spese ricorrenti e scadenze', link: '#/ricorrenze',
    descrizione: 'Mutuo, bollette, bollo… e avvisi nel Calendario' },
  { icona: '🏷️', nome: 'Categorie', link: '#/categorie',
    descrizione: 'Aggiungi, rinomina, nascondi o elimina categorie e sottocategorie' },
  { icona: '💾', nome: 'Backup ed esportazione', link: '#/backup',
    descrizione: 'Salva su iCloud Drive, ripristina, esporta per Excel' },
  { icona: '🔒', nome: 'Codice di blocco', link: '#/sicurezza',
    descrizione: 'Chiedi un codice all\'apertura dell\'app' },
];

export function disegna(contenitore) {
  contenitore.innerHTML = `
    ${VOCI.map((voce) => `
      <a class="scheda voce-menu" href="${voce.link}">
        <h2>${voce.icona} ${proteggi(voce.nome)}</h2>
        <p>${proteggi(voce.descrizione)}</p>
      </a>`).join('')}

    ${eInstallata() ? '' : `
      <section class="scheda">
        <h2>📲 Installa sull'iPhone</h2>
        <p class="aiuto">In Safari tocca <strong>Condividi</strong> (il quadrato con la freccia)
          → <strong>Aggiungi alla schermata Home</strong>. Da quel momento apri l'app dall'icona.</p>
      </section>`}

    <p class="aiuto centrato">Gestione Spese · i dati restano su questo dispositivo</p>
  `;
}
