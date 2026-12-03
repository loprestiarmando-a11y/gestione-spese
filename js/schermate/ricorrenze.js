/* ==========================================================
   SCHERMATA: SPESE RICORRENTI   (Altro → Spese ricorrenti)
   ----------------------------------------------------------
   Elenco delle ricorrenze, pulsante per aggiungerne una e
   pulsante per esportarle nel Calendario.
   ========================================================== */

import { leggiTutti } from '../db.js';
import { mappaCategorie, descriviCategoria } from '../servizi/categorie.js';
import { nomeFrequenza } from '../servizi/ricorrenze.js';
import { esportaCalendario } from '../servizi/calendario.js';
import { formattaEuro, formattaData, proteggi } from '../utils.js';

export const titolo = 'Spese ricorrenti';
export const sezione = 'altro';


export async function disegna(contenitore) {
  const categorie = await mappaCategorie();
  const ricorrenze = (await leggiTutti('ricorrenze'))
    .sort((a, b) => Number(b.attiva) - Number(a.attiva)
      || (a.prossimaScadenza < b.prossimaScadenza ? -1 : 1));

  contenitore.innerHTML = `
    <p><a href="#/altro" class="link-indietro">‹ Altro</a></p>

    <a href="#/ricorrenza" class="pulsante pulsante-principale">＋ Nuova spesa ricorrente</a>

    ${ricorrenze.length ? `
      <section class="scheda">
        <ul class="elenco-spese">
          ${ricorrenze.map((r) => {
            const categoria = categorie.get(r.categoriaId);
            return `
              <li class="${r.attiva ? '' : 'nascosta'}">
                <a href="#/ricorrenza?id=${r.id}" class="riga-spesa">
                  <span class="icona" aria-hidden="true">${proteggi(categoria?.icona || '🔁')}</span>
                  <span class="testi">
                    <span class="titolo nome">${proteggi(r.nome)}</span>
                    <span class="dettaglio">
                      ${r.tipo === 'automatica' ? '⚙️ Automatica' : '🔔 Promemoria'} ·
                      ${nomeFrequenza(r.frequenza)} ·
                      ${r.attiva ? `prossima ${formattaData(r.prossimaScadenza)}` : 'non attiva'}
                    </span>
                    <span class="dettaglio">${proteggi(descriviCategoria(categoria, r.sottocategoriaId))}</span>
                  </span>
                  <span class="importo">${r.importo ? formattaEuro(r.importo) : '—'}</span>
                </a>
              </li>`;
          }).join('')}
        </ul>
      </section>` : `
      <div class="scheda"><p class="vuoto">Nessuna spesa ricorrente.<br>
        Aggiungi il mutuo, le bollette, il bollo, lo stipendio, l'investimento mensile…</p></div>`}

    <section class="scheda">
      <h2>📅 Avvisi nel Calendario dell'iPhone</h2>
      <p class="aiuto">Crea un file con tutte le scadenze e i loro avvisi.
        Su iPhone: <strong>Salva su File</strong>, poi apri il file dall'app File e tocca
        <strong>Aggiungi tutti</strong>. Gli avvisi arriveranno anche ad app chiusa.</p>
      <p class="aiuto">Se modifichi le ricorrenze, esporta di nuovo. Consiglio: crea nel Calendario
        un calendario dedicato "Scadenze spese" e svuotalo prima di reimportare, per evitare doppioni.</p>
      <button type="button" class="pulsante" id="esporta-calendario" style="width:100%">
        Esporta nel Calendario
      </button>
    </section>
  `;

  contenitore.querySelector('#esporta-calendario').addEventListener('click', async () => {
    try {
      await esportaCalendario();
    } catch (errore) {
      console.error(errore);
      alert(`Esportazione non riuscita: ${errore.message}`);
    }
  });
}
