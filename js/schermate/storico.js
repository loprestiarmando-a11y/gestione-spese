/* ==========================================================
   SCHERMATA: STORICO
   ----------------------------------------------------------
   L'elenco di tutte le spese, raggruppate per mese, con:
   - barra di ricerca (descrizione, fornitore, note, categoria,
     importo);
   - filtro per periodo e per categoria/sottocategoria;
   - totale delle spese mostrate.

   I filtri vengono ricordati finché l'app resta aperta:
   se apri una spesa e torni indietro, li ritrovi uguali.
   ========================================================== */

import { leggiTutti, confrontaSpeseRecentiPrima } from '../db.js';
import { caricaCategorie, nomeSottocategoria } from '../servizi/categorie.js';
import { rigaSpesa } from '../componenti.js';
import {
  formattaEuro, centesimiInTesto, intervalloPeriodo, proteggi,
} from '../utils.js';

export const titolo = 'Storico';

// Filtri attuali (restano in memoria mentre l'app è aperta)
const filtri = {
  testo: '',
  periodo: 'tutto',
  dal: '',
  al: '',
  categoriaId: '',
  sottocategoriaId: '',
};

const PERIODI = [
  ['tutto', 'Tutto'],
  ['questo-mese', 'Questo mese'],
  ['mese-scorso', 'Mese scorso'],
  ['ultimi-3-mesi', 'Ultimi 3 mesi'],
  ['ultimi-12-mesi', 'Ultimi 12 mesi'],
  ['quest-anno', 'Quest\'anno'],
  ['anno-scorso', 'Anno scorso'],
  ['personalizzato', 'Scegli date…'],
];


export async function disegna(contenitore) {
  const categorie = await caricaCategorie();
  const mappa = new Map(categorie.map((c) => [c.id, c]));
  const spese = (await leggiTutti('spese')).sort(confrontaSpeseRecentiPrima);

  contenitore.innerHTML = `
    <div class="scheda filtri">
      <input type="search" id="ricerca" placeholder="🔍 Cerca…" aria-label="Cerca"
             value="${proteggi(filtri.testo)}">
      <div class="due-colonne">
        <select id="periodo" aria-label="Periodo">
          ${PERIODI.map(([v, t]) => `<option value="${v}" ${v === filtri.periodo ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
        <select id="categoria" aria-label="Categoria">
          <option value="">Tutte le categorie</option>
          ${categorie.map((c) => `<option value="${proteggi(c.id)}" ${c.id === filtri.categoriaId ? 'selected' : ''}>
            ${proteggi(c.icona)} ${proteggi(c.nome)}</option>`).join('')}
        </select>
      </div>
      <div id="date-personalizzate" class="due-colonne" hidden>
        <label>dal <input type="date" id="dal" value="${filtri.dal}"></label>
        <label>al <input type="date" id="al" value="${filtri.al}"></label>
      </div>
      <select id="sottocategoria" aria-label="Sottocategoria" hidden></select>
    </div>

    <div id="risultati"></div>
  `;

  const $ = (sel) => contenitore.querySelector(sel);

  /** Riempie il menu delle sottocategorie della categoria scelta. */
  function aggiornaSottocategorie() {
    const categoria = mappa.get(filtri.categoriaId);
    const menu = $('#sottocategoria');
    if (!categoria || !categoria.sottocategorie.length) {
      menu.hidden = true;
      filtri.sottocategoriaId = '';
      return;
    }
    menu.hidden = false;
    menu.innerHTML = `<option value="">Tutte le sottocategorie</option>
      ${categoria.sottocategorie.map((s) => `<option value="${proteggi(s.id)}"
        ${s.id === filtri.sottocategoriaId ? 'selected' : ''}>${proteggi(s.nome)}</option>`).join('')}`;
  }

  /** Controlla se una spesa contiene il testo cercato. */
  function corrispondeAllaRicerca(spesa, cerca) {
    if (!cerca) return true;
    const categoria = mappa.get(spesa.categoriaId);
    const dove = [
      spesa.descrizione, spesa.fornitore, spesa.note, spesa.metodo,
      categoria?.nome, nomeSottocategoria(categoria, spesa.sottocategoriaId),
      centesimiInTesto(spesa.importo),
    ].join(' ').toLowerCase();
    // Tutte le parole cercate devono essere presenti
    return cerca.split(/\s+/).every((parola) => dove.includes(parola));
  }

  /** Applica i filtri e ridisegna solo l'elenco (non i campi). */
  function aggiornaRisultati() {
    $('#date-personalizzate').hidden = filtri.periodo !== 'personalizzato';

    const intervallo = filtri.periodo === 'personalizzato'
      ? { dal: filtri.dal || '0000-01-01', al: filtri.al || '9999-12-31' }
      : intervalloPeriodo(filtri.periodo);
    const cerca = filtri.testo.trim().toLowerCase();

    const trovate = spese.filter((s) =>
      (!intervallo || (s.data >= intervallo.dal && s.data <= intervallo.al))
      && (!filtri.categoriaId || s.categoriaId === filtri.categoriaId)
      && (!filtri.sottocategoriaId || s.sottocategoriaId === filtri.sottocategoriaId)
      && corrispondeAllaRicerca(s, cerca));

    const totale = trovate.reduce((somma, s) => somma + s.importo, 0);

    if (!spese.length) {
      $('#risultati').innerHTML = `<div class="scheda"><p class="vuoto">Nessuna spesa ancora.<br>
        Tocca <strong>＋</strong> per inserire la prima.</p></div>`;
      return;
    }

    // Raggruppiamo per mese: { '2026-12': [spese...], ... }
    const perMese = new Map();
    for (const s of trovate) {
      const mese = s.data.slice(0, 7);
      if (!perMese.has(mese)) perMese.set(mese, []);
      perMese.get(mese).push(s);
    }

    $('#risultati').innerHTML = `
      <p class="riepilogo-filtri">
        <strong>${trovate.length}</strong> spes${trovate.length === 1 ? 'a' : 'e'} ·
        totale <strong>${formattaEuro(totale)}</strong>
      </p>
      ${trovate.length ? [...perMese].map(([mese, elenco]) => `
        <section class="scheda">
          <h2 class="intestazione-mese">
            <span>${nomeDelMese(mese)}</span>
            <span>${formattaEuro(elenco.reduce((t, s) => t + s.importo, 0))}</span>
          </h2>
          <ul class="elenco-spese">
            ${elenco.map((s) => rigaSpesa(s, mappa.get(s.categoriaId))).join('')}
          </ul>
        </section>`).join('') : '<div class="scheda"><p class="vuoto">Nessuna spesa trovata con questi filtri.</p></div>'}
    `;
  }

  // Ogni modifica dei filtri aggiorna l'elenco
  $('#ricerca').addEventListener('input', (e) => { filtri.testo = e.target.value; aggiornaRisultati(); });
  $('#periodo').addEventListener('change', (e) => { filtri.periodo = e.target.value; aggiornaRisultati(); });
  $('#dal').addEventListener('change', (e) => { filtri.dal = e.target.value; aggiornaRisultati(); });
  $('#al').addEventListener('change', (e) => { filtri.al = e.target.value; aggiornaRisultati(); });
  $('#categoria').addEventListener('change', (e) => {
    filtri.categoriaId = e.target.value;
    filtri.sottocategoriaId = '';
    aggiornaSottocategorie();
    aggiornaRisultati();
  });
  $('#sottocategoria').addEventListener('change', (e) => { filtri.sottocategoriaId = e.target.value; aggiornaRisultati(); });

  aggiornaSottocategorie();
  aggiornaRisultati();
}

/** "2026-12" → "Dicembre 2026" */
function nomeDelMese(annoMese) {
  const [a, m] = annoMese.split('-').map(Number);
  const testo = new Date(a, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}
