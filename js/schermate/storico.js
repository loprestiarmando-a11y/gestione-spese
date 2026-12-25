/* ==========================================================
   SCHERMATA: STORICO
   ----------------------------------------------------------
   L'elenco di tutti i movimenti, divisi per mese e per giorno, con:
   - barra di ricerca (descrizione, fornitore, note, categoria,
     importo);
   - filtro per periodo e per categoria/sottocategoria;
   - totale delle spese mostrate.

   I filtri vengono ricordati finché l'app resta aperta:
   se apri una spesa e torni indietro, li ritrovi uguali.

   Altre schermate possono aprirla già filtrata, per esempio:
   #/storico?categoria=auto&dal=2026-12-01&al=2026-12-31
   ========================================================== */

import { leggiTutti, confrontaSpeseRecentiPrima } from '../db.js';
import { caricaCategorie, nomeSottocategoria } from '../servizi/categorie.js';
import { rigaSpesa } from '../componenti.js';
import { TIPI_MOVIMENTO, tipoDi } from '../dati-iniziali.js';
import { bilancio } from '../servizi/bilancio.js';
import { icona } from '../icone.js';
import {
  formattaEuro, centesimiInTesto, intervalloPeriodo, nomeGiorno, proteggi,
} from '../utils.js';

export const titolo = 'Storico';

// Filtri attuali (restano in memoria mentre l'app è aperta)
const FILTRI_VUOTI = {
  testo: '',
  tipo: '',            // '' = tutti, oppure 'spesa', 'entrata', 'investimento'
  periodo: 'tutto',
  dal: '',
  al: '',
  categoriaId: '',
  sottocategoriaId: '',
};
const filtri = { ...FILTRI_VUOTI };

// Con anni di dati l'elenco è lungo: ne mostriamo un po' alla volta
const RIGHE_PER_VOLTA = 150;
let righeMostrate = RIGHE_PER_VOLTA;

const NOMI_TIPI = [['', 'Tutti'], ['spesa', 'Spese'], ['entrata', 'Entrate'], ['investimento', 'Investiti']];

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


export async function disegna(contenitore, parametri = {}) {
  const categorie = await caricaCategorie();
  const mappa = new Map(categorie.map((c) => [c.id, c]));
  const spese = (await leggiTutti('spese')).sort(confrontaSpeseRecentiPrima);

  // Filtri richiesti da un'altra schermata: sostituiscono quelli ricordati
  if (parametri.categoria || parametri.dal) {
    Object.assign(filtri, FILTRI_VUOTI, {
      categoriaId: parametri.categoria || '',
      periodo: parametri.dal ? 'personalizzato' : 'tutto',
      dal: parametri.dal || '',
      al: parametri.al || '',
    });
    righeMostrate = RIGHE_PER_VOLTA;
  }

  // Valgono una volta sola: se poi li cambi e torni qui da un movimento,
  // non devono ricomparire quelli scritti nell'indirizzo
  if (Object.keys(parametri).length) history.replaceState(history.state, '', '#/storico');

  contenitore.innerHTML = `
    <div class="cerca">
      ${icona('cerca')}
      <input type="search" id="ricerca" placeholder="Cerca nome, negozio, importo…" aria-label="Cerca"
             enterkeyhint="search" value="${proteggi(filtri.testo)}">
    </div>

    <div class="linguette" role="group" aria-label="Tipo di movimento">
      ${NOMI_TIPI.map(([id, nome]) => `<button type="button" data-tipo="${id}">${nome}</button>`).join('')}
    </div>

    <details class="altri-filtri" ${filtri.periodo !== 'tutto' || filtri.categoriaId ? 'open' : ''}>
      <summary>${icona('filtri')} Periodo e categoria ${icona('giu')}</summary>
      <div class="scheda modulo">
        <div class="due-colonne">
          <select id="periodo" aria-label="Periodo">
            ${PERIODI.map(([v, t]) => `<option value="${v}" ${v === filtri.periodo ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
          <select id="categoria" aria-label="Categoria">
            <option value="">Tutte le categorie</option>
            ${TIPI_MOVIMENTO.map((t) => `<optgroup label="${t.nome}">
              ${categorie.filter((c) => tipoDi(c) === t.id).map((c) => `<option value="${proteggi(c.id)}"
                ${c.id === filtri.categoriaId ? 'selected' : ''}>${proteggi(c.icona)} ${proteggi(c.nome)}</option>`).join('')}
            </optgroup>`).join('')}
          </select>
        </div>
        <div id="date-personalizzate" class="due-colonne" hidden>
          <label>dal <input type="date" id="dal" value="${proteggi(filtri.dal)}"></label>
          <label>al <input type="date" id="al" value="${proteggi(filtri.al)}"></label>
        </div>
        <select id="sottocategoria" aria-label="Sottocategoria" hidden></select>
      </div>
    </details>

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
      centesimiInTesto(spesa.importo), formattaEuro(spesa.importo), // "1950,00" e "1.950,00"
    ].join(' ');
    // Tutte le parole cercate devono essere presenti
    return cerca.split(/\s+/).every((parola) => senzaAccenti(dove).includes(parola));
  }

  /** Applica i filtri e ridisegna solo l'elenco (non i campi). */
  function aggiornaRisultati() {
    $('#date-personalizzate').hidden = filtri.periodo !== 'personalizzato';
    contenitore.querySelectorAll('[data-tipo]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.tipo === filtri.tipo));
    });

    const intervallo = filtri.periodo === 'personalizzato'
      ? { dal: filtri.dal || '0000-01-01', al: filtri.al || '9999-12-31' }
      : intervalloPeriodo(filtri.periodo);
    const cerca = senzaAccenti(filtri.testo.trim());

    const trovate = spese.filter((s) =>
      (!intervallo || (s.data >= intervallo.dal && s.data <= intervallo.al))
      && (!filtri.tipo || tipoDi(s) === filtri.tipo)
      && (!filtri.categoriaId || s.categoriaId === filtri.categoriaId)
      && (!filtri.sottocategoriaId || s.sottocategoriaId === filtri.sottocategoriaId)
      && corrispondeAllaRicerca(s, cerca));

    if (!spese.length) {
      $('#risultati').innerHTML = `<div class="scheda"><p class="vuoto">Qui troverai tutti i tuoi movimenti.<br>
        <a href="#/nuova">Inserisci il primo</a></p></div>`;
      return;
    }

    // Raggruppiamo per mese: { '2026-12': [spese...], ... }
    // I totali contano tutto il mese, anche le righe non ancora mostrate
    const perMese = raggruppaPerMese(trovate);
    const filtrato = JSON.stringify(filtri) !== JSON.stringify(FILTRI_VUOTI);

    let disponibili = righeMostrate;
    const mesi = [];
    for (const [mese, elenco] of perMese) {
      if (disponibili <= 0) break;
      mesi.push(`
        <section class="scheda">
          <h2 class="intestazione-mese">
            <span>${nomeDelMese(mese)}</span>
            <span class="riassunto-mese">${riassunto(elenco)}</span>
          </h2>
          ${righePerGiorno(elenco.slice(0, disponibili))}
        </section>`);
      disponibili -= elenco.length;
    }

    $('#risultati').innerHTML = `
      <div class="riepilogo-filtri">
        <span role="status"><strong>${trovate.length}</strong> moviment${trovate.length === 1 ? 'o' : 'i'}${
          filtrato && trovate.length ? ` · ${riassunto(trovate)}` : ''}</span>
        ${filtrato ? '<button type="button" class="pulsante-testo" data-azzera>Azzera filtri</button>' : ''}
      </div>
      ${mesi.join('') || '<div class="scheda"><p class="vuoto">Nessun movimento con questi filtri.</p></div>'}
      ${trovate.length > righeMostrate ? `
        <button type="button" class="pulsante largo scheda-esterna" data-altri>
          Mostra altri (${trovate.length - righeMostrate})</button>` : ''}
    `;
  }

  /** Le righe di un mese, con il nome del giorno sopra ogni gruppo. */
  function righePerGiorno(elenco) {
    let html = '';
    let giorno = null;
    for (const s of elenco) {
      if (s.data !== giorno) {
        html += `${giorno ? '</ul>' : ''}<h3 class="giorno">${nomeGiorno(s.data)}</h3><ul class="elenco-spese">`;
        giorno = s.data;
      }
      html += rigaSpesa(s, mappa.get(s.categoriaId), { conData: false });
    }
    return `${html}</ul>`;
  }

  /** Cambia un filtro e riparte dall'inizio dell'elenco. */
  function filtra(modifiche) {
    Object.assign(filtri, modifiche);
    righeMostrate = RIGHE_PER_VOLTA;
    aggiornaRisultati();
  }

  $('#ricerca').addEventListener('input', (e) => filtra({ testo: e.target.value }));
  $('#periodo').addEventListener('change', (e) => filtra({ periodo: e.target.value }));
  $('#dal').addEventListener('change', (e) => filtra({ dal: e.target.value }));
  $('#al').addEventListener('change', (e) => filtra({ al: e.target.value }));
  $('#categoria').addEventListener('change', (e) => {
    Object.assign(filtri, { categoriaId: e.target.value, sottocategoriaId: '' });
    aggiornaSottocategorie();
    filtra({});
  });
  $('#sottocategoria').addEventListener('change', (e) => filtra({ sottocategoriaId: e.target.value }));

  contenitore.onclick = (evento) => {
    const pulsante = evento.target.closest('button');
    if (!pulsante) return;
    if (pulsante.dataset.tipo !== undefined) filtra({ tipo: pulsante.dataset.tipo });
    if (pulsante.dataset.altri !== undefined) {
      righeMostrate += RIGHE_PER_VOLTA;
      aggiornaRisultati();
    }
    if (pulsante.dataset.azzera !== undefined) {
      Object.assign(filtri, FILTRI_VUOTI);
      righeMostrate = RIGHE_PER_VOLTA;
      disegna(contenitore);
    }
  };

  aggiornaSottocategorie();
  aggiornaRisultati();
  if (parametri.cerca) setTimeout(() => $('#ricerca').focus());
}

/** Minuscolo e senza accenti: "caffe" deve trovare "Caffè". */
function senzaAccenti(testo) {
  return testo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Divide i movimenti per mese, mantenendo l'ordine. */
function raggruppaPerMese(movimenti) {
  const gruppi = new Map();
  for (const m of movimenti) {
    const mese = m.data.slice(0, 7);
    if (!gruppi.has(mese)) gruppi.set(mese, []);
    gruppi.get(mese).push(m);
  }
  return gruppi;
}

/**
 * Totali compatti di un gruppo di movimenti, solo quelli presenti:
 * "spese 120,00 € · entrate +1.800,00 € · investiti 200,00 €"
 */
function riassunto(movimenti) {
  const c = bilancio(movimenti);
  const parti = [];
  if (c.spese) parti.push(`spese <strong>${formattaEuro(c.spese)}</strong>`);
  if (c.entrate) parti.push(`entrate <strong class="importo-entrata">+${formattaEuro(c.entrate)}</strong>`);
  if (c.investito) parti.push(`investiti <strong class="importo-investimento">${formattaEuro(c.investito)}</strong>`);
  return parti.join(' · ') || formattaEuro(0);
}

/** "2026-12" → "Dicembre 2026" */
function nomeDelMese(annoMese) {
  const [a, m] = annoMese.split('-').map(Number);
  const testo = new Date(a, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}
