/* ==========================================================
   SCHERMATA: BUDGET   (Altro → Budget)
   ----------------------------------------------------------
   Quanto vuoi spendere al massimo ogni mese, in totale e (se
   vuoi) per singola categoria. Accanto a ogni campo c'è la
   media dei mesi scorsi, per scegliere cifre realistiche.
   Un campo vuoto = nessun limite.
   ========================================================== */

import { leggiTutti } from '../db.js';
import { caricaCategorie } from '../servizi/categorie.js';
import { leggiBudget, salvaBudget, medieMensili } from '../servizi/budget.js';
import { diTipo } from '../servizi/bilancio.js';
import { bollo } from '../componenti.js';
import { icona } from '../icone.js';
import {
  oggi, leggiImporto, centesimiInTesto, formattaEuroTondo, proteggi, mostraAvviso, tornaIndietro,
} from '../utils.js';

export const titolo = 'Budget mensile';
export const sezione = 'altro';
export const indietro = '#/altro';


export async function disegna(contenitore) {
  const budget = await leggiBudget();
  const categorie = (await caricaCategorie('spesa')).filter((c) => !c.nascosta || budget.categorie[c.id]);
  const medie = medieMensili(diTipo(await leggiTutti('spese'), 'spesa'), oggi().slice(0, 7));

  const testo = (centesimi) => (centesimi ? centesimiInTesto(centesimi).replace(/,00$/, '') : '');
  const media = (centesimi) => (centesimi ? `<small>di solito ${formattaEuroTondo(centesimi)}</small>` : '');

  contenitore.innerHTML = `
    <form class="modulo" novalidate>
      <div class="scheda campo-importo">
        <label for="totale">In tutto, ogni mese</label>
        <div class="importo-riga">
          <span aria-hidden="true">€</span>
          <input id="totale" name="totale" inputmode="decimal" autocomplete="off" placeholder="0"
                 value="${testo(budget.totale)}">
        </div>
        ${medie.totale ? `<p class="aiuto">${medie.mesi === 1 ? 'Il mese scorso hai speso' : `Nei ${medie.mesi} mesi scorsi hai speso in media, ogni mese,`}
          <strong>${formattaEuroTondo(medie.totale)}</strong>.</p>` : ''}
      </div>

      <div class="scheda">
        <h2>Per categoria</h2>
        <p class="aiuto">Facoltativo: lascia vuote quelle che non vuoi limitare.</p>
        ${medie.mesi ? `
          <button type="button" class="pulsante-testo" id="suggerisci">${icona('scintille')} Riempi con le mie medie</button>` : ''}
        ${categorie.map((c) => `
          <label class="riga-budget">
            ${bollo(c)}
            <span class="testi">${proteggi(c.nome)} ${media(medie.categorie[c.id])}</span>
            <input inputmode="decimal" autocomplete="off" placeholder="—" data-categoria="${proteggi(c.id)}"
                   value="${testo(budget.categorie[c.id])}">
          </label>`).join('')}
      </div>

      <p class="errore" role="alert" hidden></p>
      <div class="barra-salva"><button type="submit" class="pulsante pulsante-principale">Salva budget</button></div>
    </form>
  `;

  const campiCategoria = [...contenitore.querySelectorAll('[data-categoria]')];

  // Proposta: la media arrotondata alla decina superiore, solo nei campi vuoti
  contenitore.querySelector('#suggerisci')?.addEventListener('click', () => {
    for (const campo of campiCategoria) {
      const valore = medie.categorie[campo.dataset.categoria];
      if (!campo.value && valore) campo.value = Math.ceil(valore / 1000) * 10;
    }
  });

  contenitore.querySelector('form').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const errore = contenitore.querySelector('.errore');
    errore.hidden = true;

    const nuovo = { totale: null, categorie: {} };
    for (const campo of [contenitore.querySelector('#totale'), ...campiCategoria]) {
      if (!campo.value.trim()) continue;
      const importo = leggiImporto(campo.value);
      if (importo === null) {
        errore.textContent = `"${campo.value}" non è un importo valido`;
        errore.hidden = false;
        campo.focus();
        return;
      }
      if (!importo) continue; // 0 = nessun limite
      if (campo.dataset.categoria) nuovo.categorie[campo.dataset.categoria] = importo;
      else nuovo.totale = importo;
    }
    await salvaBudget(nuovo);
    mostraAvviso('Budget salvato');
    tornaIndietro('#/home');
  });
}
