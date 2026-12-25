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
import { bollo, informa } from '../componenti.js';
import { icona } from '../icone.js';
import { tipoDi } from '../dati-iniziali.js';
import { formattaEuro, formattaEuroTondo, formattaDataBreve, proteggi } from '../utils.js';

export const titolo = 'Ricorrenze';
export const sezione = 'altro';
export const indietro = '#/altro';


export async function disegna(contenitore) {
  const categorie = await mappaCategorie();
  const ricorrenze = (await leggiTutti('ricorrenze'))
    .sort((a, b) => Number(b.attiva) - Number(a.attiva)
      || (a.prossimaScadenza < b.prossimaScadenza ? -1 : 1));

  // Quanto pesano al mese gli impegni di spesa (un bollo annuale vale 1/12)
  const alMese = ricorrenze
    .filter((r) => r.attiva && r.importo && tipoDi(categorie.get(r.categoriaId)) === 'spesa')
    .reduce((t, r) => t + r.importo / r.frequenza, 0);

  contenitore.innerHTML = `
    <a href="#/ricorrenza" class="pulsante pulsante-principale">${icona('piu')} Nuova ricorrenza</a>

    ${alMese ? `
      <section class="scheda">
        <h2>Spese fisse</h2>
        <p class="totale-grande">${formattaEuroTondo(alMese)}</p>
        <p class="sottotitolo">al mese, distribuendo quelle meno frequenti sull'anno
          (${formattaEuroTondo(alMese * 12)} in un anno)</p>
      </section>` : ''}

    ${ricorrenze.length ? `
      <section class="scheda">
        <ul class="elenco-spese">
          ${ricorrenze.map((r) => {
            const categoria = categorie.get(r.categoriaId);
            return `
              <li class="${r.attiva ? '' : 'nascosta'}">
                <a href="#/ricorrenza?id=${r.id}" class="riga-spesa">
                  ${bollo(categoria, '🔁')}
                  <span class="testi">
                    <span class="titolo nome">${proteggi(r.nome)}</span>
                    <span class="dettaglio">
                      ${nomeFrequenza(r.frequenza)} ·
                      ${r.attiva ? `prossima ${formattaDataBreve(r.prossimaScadenza)}` : 'non attiva'}
                    </span>
                    <span class="dettaglio">${r.tipo === 'automatica' ? 'Automatica' : 'Promemoria'} ·
                      ${proteggi(descriviCategoria(categoria, r.sottocategoriaId))}</span>
                  </span>
                  <span class="importo">${r.importo ? formattaEuro(r.importo) : '—'}</span>
                </a>
              </li>`;
          }).join('')}
        </ul>
      </section>` : `
      <div class="scheda"><p class="vuoto">Ancora nessuna ricorrenza.<br>
        Aggiungi il mutuo, le bollette, il bollo, lo stipendio, l'investimento mensile…</p></div>`}

    <section class="scheda">
      <h2>Avvisi nel Calendario dell'iPhone</h2>
      <p class="aiuto">Crea un file con tutte le scadenze e i loro avvisi.
        Su iPhone: <strong>Salva su File</strong>, poi apri il file dall'app File e tocca
        <strong>Aggiungi tutti</strong>. Gli avvisi arriveranno anche ad app chiusa.</p>
      <p class="aiuto">Se modifichi le ricorrenze, esporta di nuovo. Consiglio: crea nel Calendario
        un calendario dedicato "Scadenze spese" e svuotalo prima di reimportare, per evitare doppioni.</p>
      <p></p><button type="button" class="pulsante largo" id="esporta-calendario">
        ${icona('calendario')} Esporta nel Calendario
      </button>
    </section>
  `;

  contenitore.querySelector('#esporta-calendario').addEventListener('click', async () => {
    try {
      await esportaCalendario();
    } catch (errore) {
      console.error(errore);
      informa('Esportazione non riuscita', errore.message);
    }
  });
}
