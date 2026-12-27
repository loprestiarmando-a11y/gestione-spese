/* ==========================================================
   SCHERMATA: SPESA RICORRENTE (nuova o modifica)
   ----------------------------------------------------------
   - #/ricorrenza        → nuova (con modelli pronti: mutuo, bollo…)
   - #/ricorrenza?id=3   → modifica / duplica / elimina
   - #/ricorrenza?copia=3 → nuova, partendo da una copia della n° 3
   - #/ricorrenza?movimento=5 → nuova, partendo dal movimento n° 5
   ========================================================== */

import { leggi, salva, elimina } from '../db.js';
import { caricaCategorie } from '../servizi/categorie.js';
import { FREQUENZE, MODELLI, creaSpeseAutomatiche } from '../servizi/ricorrenze.js';
import { METODI_PAGAMENTO, TIPI_MOVIMENTO, tipoDi } from '../dati-iniziali.js';
import { chiediConferma } from '../componenti.js';
import { icona } from '../icone.js';
import {
  oggi, aggiungiMesi, leggiImporto, centesimiInTesto, proteggi, mostraAvviso,
} from '../utils.js';

export function titolo(parametri) {
  if (parametri.copia) return 'Duplica ricorrenza';
  return parametri.id ? 'Modifica ricorrenza' : 'Nuova ricorrenza';
}
export const sezione = 'altro';
export const indietro = '#/ricorrenze';

const PREAVVISI = [[0, 'Il giorno stesso'], [1, '1 giorno prima'], [3, '3 giorni prima'],
  [7, '1 settimana prima'], [15, '15 giorni prima'], [30, '1 mese prima']];


export async function disegna(contenitore, parametri) {
  const categorie = await caricaCategorie();
  const esistente = parametri.id ? await leggi('ricorrenze', Number(parametri.id)) : null;
  const originale = parametri.copia ? await leggi('ricorrenze', Number(parametri.copia)) : null;
  const movimento = parametri.movimento ? await leggi('spese', Number(parametri.movimento)) : null;
  if ((parametri.id && !esistente) || (parametri.copia && !originale) || (parametri.movimento && !movimento)) {
    contenitore.innerHTML = `<div class="scheda"><p class="vuoto">${parametri.movimento ? 'Movimento non trovato' : 'Ricorrenza non trovata'}.</p></div>`;
    return;
  }

  /** Il movimento è già registrato: la prima scadenza è la prossima da oggi in poi. */
  const prossimaDopo = (frequenza) => {
    for (let n = 1; ; n += 1) {
      const data = aggiungiMesi(movimento.data, frequenza * n);
      if (data > oggi()) return data;
    }
  };

  const r = esistente || (originale && { ...originale, attiva: true }) || (movimento && {
    nome: movimento.descrizione || movimento.fornitore || categorie.find((c) => c.id === movimento.categoriaId)?.nome || '',
    tipo: 'automatica',
    importo: movimento.importo,
    categoriaId: movimento.categoriaId,
    sottocategoriaId: movimento.sottocategoriaId,
    fornitore: movimento.fornitore,
    metodo: movimento.metodo,
    frequenza: 1,
    prossimaScadenza: prossimaDopo(1),
    giorno: Number(movimento.data.slice(8, 10)),
    preavviso: 0,
    attiva: true,
  }) || {
    tipo: 'promemoria', frequenza: 1, prossimaScadenza: oggi(), preavviso: 3, attiva: true,
  };

  // Categorie raggruppate per tipo (spese, entrate, investimenti)
  const opzioniCategorie = TIPI_MOVIMENTO.map((t) => `<optgroup label="${t.icona} ${t.nome}">
    ${categorie
    .filter((c) => tipoDi(c) === t.id && (!c.nascosta || c.id === r.categoriaId))
    .map((c) => `<option value="${proteggi(c.id)}" ${c.id === r.categoriaId ? 'selected' : ''}>
      ${proteggi(c.icona)} ${proteggi(c.nome)}</option>`).join('')}
  </optgroup>`).join('');

  contenitore.innerHTML = `
    ${originale ? `<p class="aiuto">Copia di "${proteggi(originale.nome)}": cambia quello che serve e salva. L'originale resta com'è.</p>` : ''}
    ${movimento ? '<p class="aiuto">Controlla frequenza e importo, poi salva: l\'app registrerà i prossimi da sola.</p>' : ''}
    ${esistente || originale || movimento ? '' : `
      <section class="scheda">
        <h2>Parti da un modello</h2>
        <p class="aiuto">Vale anche per le entrate (stipendio) e gli investimenti.</p>
        <div class="chips">
          ${MODELLI.map((m, i) => `<button type="button" class="chip" data-modello="${i}">${proteggi(m.nome)}</button>`).join('')}
        </div>
      </section>`}

    <form id="modulo-ricorrenza" class="modulo" novalidate>
      <div class="scheda">
        <label class="campo"><span>Nome</span>
          <input name="nome" required placeholder="es. Mutuo" value="${proteggi(r.nome)}"></label>

        <fieldset class="campo scelta-tipo">
          <legend>Tipo</legend>
          <label><input type="radio" name="tipo" value="automatica" ${r.tipo === 'automatica' ? 'checked' : ''}>
            <span><strong>Automatica</strong>Importo fisso: l'app la registra da sola (es. mutuo)</span></label>
          <label><input type="radio" name="tipo" value="promemoria" ${r.tipo === 'promemoria' ? 'checked' : ''}>
            <span><strong>Promemoria</strong>Importo variabile: te la ricorda e la registri tu (es. bollette)</span></label>
        </fieldset>

        <label class="campo"><span id="etichetta-importo">Importo</span>
          <input name="importo" inputmode="decimal" placeholder="0,00"
                 value="${r.importo ? centesimiInTesto(r.importo) : ''}"></label>
      </div>

      <div class="scheda">
        <div class="due-colonne">
          <label class="campo"><span>Categoria</span>
            <select name="categoriaId"><option value="">—</option>${opzioniCategorie}</select></label>
          <label class="campo"><span>Sottocategoria</span>
            <select name="sottocategoriaId"></select></label>
        </div>
        <div class="due-colonne">
          <label class="campo"><span>Frequenza</span>
            <select name="frequenza">
              ${FREQUENZE.map(([v, t]) => `<option value="${v}" ${v === r.frequenza ? 'selected' : ''}>${t}</option>`).join('')}
            </select></label>
          <label class="campo"><span>Prossima scadenza</span>
            <input type="date" name="prossimaScadenza" required value="${proteggi(r.prossimaScadenza)}"></label>
        </div>
        <label class="campo"><span>Avvisami</span>
          <select name="preavviso">
            ${PREAVVISI.map(([v, t]) => `<option value="${v}" ${v === r.preavviso ? 'selected' : ''}>${t}</option>`).join('')}
          </select></label>
      </div>

      <details class="scheda" ${r.fornitore || r.fine || r.metodo ? 'open' : ''}>
        <summary>Altri dettagli</summary>
        <label class="campo"><span>Fornitore</span>
          <input name="fornitore" placeholder="es. Banca, Enel…" value="${proteggi(r.fornitore)}"></label>
        <label class="campo"><span>Metodo di pagamento</span>
          <select name="metodo"><option value="">—</option>
            ${METODI_PAGAMENTO.map((m) => `<option ${m === r.metodo ? 'selected' : ''}>${proteggi(m)}</option>`).join('')}
          </select></label>
        <label class="campo"><span>Ultima scadenza (facoltativa, es. fine del mutuo)</span>
          <input type="date" name="fine" value="${proteggi(r.fine)}"></label>
        <label class="campo-check"><input type="checkbox" name="attiva" ${r.attiva ? 'checked' : ''}> Attiva</label>
      </details>

      <p class="errore" id="errore-ricorrenza" hidden></p>
      ${esistente ? `
        <div class="riga-pulsanti esterni">
          <a href="#/ricorrenza?copia=${esistente.id}" class="pulsante">${icona('copia')} Duplica</a>
          <button type="button" id="elimina" class="pulsante pulsante-pericolo">${icona('cestino')} Elimina</button>
        </div>` : ''}
      <div class="barra-salva"><button type="submit" class="pulsante pulsante-principale">Salva</button></div>
    </form>
  `;

  const modulo = contenitore.querySelector('#modulo-ricorrenza');
  const campi = modulo.elements;
  const errore = contenitore.querySelector('#errore-ricorrenza');

  /** Aggiorna il menu delle sottocategorie in base alla categoria. */
  function aggiornaSottocategorie(selezionata) {
    const categoria = categorie.find((c) => c.id === campi.categoriaId.value);
    campi.sottocategoriaId.innerHTML = '<option value="">—</option>'
      + (categoria?.sottocategorie || [])
        .filter((s) => !s.nascosta || s.id === selezionata)
        .map((s) => `<option value="${proteggi(s.id)}" ${s.id === selezionata ? 'selected' : ''}>${proteggi(s.nome)}</option>`)
        .join('');
  }

  /** L'importo è obbligatorio solo per le automatiche. */
  function aggiornaEtichettaImporto() {
    contenitore.querySelector('#etichetta-importo').textContent = campi.tipo.value === 'automatica'
      ? 'Importo (obbligatorio)'
      : 'Importo indicativo (facoltativo, lo confermi ogni volta)';
  }

  campi.categoriaId.addEventListener('change', () => aggiornaSottocategorie(null));
  modulo.querySelectorAll('[name=tipo]').forEach((radio) => radio.addEventListener('change', aggiornaEtichettaImporto));
  aggiornaSottocategorie(r.sottocategoriaId);
  aggiornaEtichettaImporto();

  // Se cambi la frequenza, la scadenza si ricalcola dalla data del movimento
  if (movimento) {
    campi.frequenza.addEventListener('change', () => {
      campi.prossimaScadenza.value = prossimaDopo(Number(campi.frequenza.value));
    });
  }

  // Modelli pronti
  contenitore.querySelector('.chips')?.addEventListener('click', (evento) => {
    const indice = evento.target.closest('[data-modello]')?.dataset.modello;
    if (indice === undefined) return;
    const m = MODELLI[indice];
    campi.nome.value = m.nome;
    modulo.querySelector(`[name=tipo][value=${m.tipo}]`).checked = true;
    if (categorie.some((c) => c.id === m.categoriaId)) campi.categoriaId.value = m.categoriaId;
    aggiornaSottocategorie(m.sottocategoriaId);
    campi.frequenza.value = String(m.frequenza);
    if (m.metodo) campi.metodo.value = m.metodo;
    if (m.importo) campi.importo.value = centesimiInTesto(m.importo);
    aggiornaEtichettaImporto();
    campi.importo.focus();
  });

  modulo.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const mostraErrore = (t) => { errore.textContent = t; errore.hidden = false; };
    errore.hidden = true;

    const importo = campi.importo.value.trim() ? leggiImporto(campi.importo.value) : null;
    const tipo = campi.tipo.value;

    if (!campi.nome.value.trim()) return mostraErrore('Scrivi un nome');
    if (campi.importo.value.trim() && (importo === null || importo <= 0)) return mostraErrore('Importo non valido');
    if (tipo === 'automatica' && !importo) return mostraErrore('Per le spese automatiche serve l\'importo');
    if (!campi.categoriaId.value) return mostraErrore('Scegli una categoria');
    if (!campi.prossimaScadenza.value) return mostraErrore('Indica la prossima scadenza');
    if (campi.fine.value && campi.fine.value < campi.prossimaScadenza.value) {
      return mostraErrore('L\'ultima scadenza deve venire dopo la prossima');
    }

    // Se automatica con scadenza già passata, avvisiamo: verranno create le spese arretrate
    if (tipo === 'automatica' && campi.prossimaScadenza.value < oggi()
        && !(await chiediConferma({
          titolo: 'La scadenza è nel passato',
          testo: 'L\'app registrerà subito tutte le spese arretrate fino a oggi.',
          conferma: 'Registra le arretrate',
        }))) {
      return undefined;
    }

    const id = await salva('ricorrenze', {
      ...(esistente || {}),
      nome: campi.nome.value.trim(),
      tipo,
      importo,
      categoriaId: campi.categoriaId.value,
      sottocategoriaId: campi.sottocategoriaId.value || null,
      frequenza: Number(campi.frequenza.value),
      prossimaScadenza: campi.prossimaScadenza.value,
      // Se la data non è cambiata teniamo il giorno di prima: una scadenza del 31
      // che a febbraio cade il 28 deve poi tornare al 31
      giorno: r.giorno && (campi.prossimaScadenza.value === r.prossimaScadenza
        || (movimento && campi.prossimaScadenza.value === prossimaDopo(Number(campi.frequenza.value))))
        ? r.giorno : Number(campi.prossimaScadenza.value.slice(8, 10)),
      preavviso: Number(campi.preavviso.value),
      fornitore: campi.fornitore.value.trim(),
      metodo: campi.metodo.value,
      fine: campi.fine.value,
      attiva: campi.attiva.checked,
    });

    // Colleghiamo il movimento di partenza, così non propone di farlo due volte
    if (movimento) await salva('spese', { ...movimento, ricorrenzaId: id });

    // Crea subito eventuali spese automatiche già scadute
    const create = await creaSpeseAutomatiche();
    mostraAvviso(create ? `Salvata, con ${create} moviment${create === 1 ? 'o' : 'i'} arretrat${create === 1 ? 'o' : 'i'}` : 'Ricorrenza salvata');
    location.hash = '#/ricorrenze';
    return undefined;
  });

  contenitore.querySelector('#elimina')?.addEventListener('click', async () => {
    await elimina('ricorrenze', esistente.id);
    mostraAvviso('Ricorrenza eliminata', {
      azione: 'Annulla',
      alTocco: async () => {
        await salva('ricorrenze', esistente);
        window.dispatchEvent(new Event('dati-cambiati'));
      },
    });
    location.hash = '#/ricorrenze';
  });
}
