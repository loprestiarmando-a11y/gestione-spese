/* ==========================================================
   SCHERMATA: RIEPILOGHI
   ----------------------------------------------------------
   Tre viste, scelte con le linguette in alto:

   MESE
   - totale del mese, confronto con il mese precedente e con lo
     stesso mese dell'anno scorso;
   - ciambella per categoria, con il confronto di ogni categoria.

   ANNO
   - totale dell'anno e media mensile;
   - confronto con l'anno precedente (anche "alla stessa data");
   - barre mese per mese: quest'anno contro l'anno prima;
   - tabella delle categorie: quest'anno contro l'anno prima.

   ANDAMENTO
   - scegli una categoria (o sottocategoria, es. "Luce") e vedi
     gli ultimi 12 mesi confrontati con i 12 mesi precedenti.
   ========================================================== */

import { leggiTutti } from '../db.js';
import { caricaCategorie } from '../servizi/categorie.js';
import { graficoBarre, graficoCiambella } from '../servizi/grafici.js';
import { formattaEuro, dataInTesto, proteggi } from '../utils.js';

export const titolo = 'Riepiloghi';

const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio',
  'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

// Stato della schermata (resta in memoria mentre l'app è aperta)
const oggi = new Date();
const stato = {
  vista: 'mese',
  anno: oggi.getFullYear(),
  mese: oggi.getMonth(), // 0 = gennaio
  categoriaId: '',
  sottocategoriaId: '',
};


/* ---------- Funzioni di calcolo ---------- */

/** Somma degli importi delle spese tra due date (incluse). */
function somma(spese, dal, al) {
  let totale = 0;
  for (const s of spese) if (s.data >= dal && s.data <= al) totale += s.importo;
  return totale;
}

/** Primo e ultimo giorno di un mese ("AAAA-MM-GG"). */
function limitiMese(anno, mese) {
  return {
    dal: dataInTesto(new Date(anno, mese, 1)),
    al: dataInTesto(new Date(anno, mese + 1, 0)),
  };
}

/** Somme per categoria in un periodo: Map(categoriaId → centesimi). */
function perCategoria(spese, dal, al) {
  const mappa = new Map();
  for (const s of spese) {
    if (s.data >= dal && s.data <= al) mappa.set(s.categoriaId, (mappa.get(s.categoriaId) || 0) + s.importo);
  }
  return mappa;
}

/**
 * Riquadro di confronto: "▲ +45,00 € (+12%)".
 * In rosso se spendi di più, in verde se spendi di meno.
 */
function variazione(attuale, precedente) {
  if (!precedente && !attuale) return '<span class="variazione">—</span>';
  if (!precedente) return '<span class="variazione">nessun dato prima</span>';
  const diff = attuale - precedente;
  const perc = Math.round((diff / precedente) * 100);
  if (diff === 0) return '<span class="variazione">= uguale</span>';
  const classe = diff > 0 ? 'in-aumento' : 'in-calo';
  const segno = diff > 0 ? '+' : '−';
  return `<span class="variazione ${classe}">${diff > 0 ? '▲' : '▼'} ${segno}${formattaEuro(Math.abs(diff))}
    (${segno}${Math.abs(perc)}%)</span>`;
}

/** Una scheda con il confronto tra due periodi. */
function schedaConfronto(etichetta, nomePrecedente, attuale, precedente) {
  return `
    <div class="confronto">
      <span class="etichetta">${etichetta}</span>
      <span class="valore">${formattaEuro(precedente)} <small>${proteggi(nomePrecedente)}</small></span>
      ${variazione(attuale, precedente)}
    </div>`;
}


/* ---------- Disegno ---------- */

export async function disegna(contenitore) {
  const spese = await leggiTutti('spese');
  const categorie = await caricaCategorie();
  const mappa = new Map(categorie.map((c) => [c.id, c]));

  /** Ridisegna solo la parte sotto le linguette. */
  function aggiorna() {
    contenitore.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === stato.vista)));
    const area = contenitore.querySelector('#area-riepilogo');
    if (!spese.length) {
      area.innerHTML = '<div class="scheda"><p class="vuoto">Inserisci qualche spesa per vedere i riepiloghi.</p></div>';
      return;
    }
    if (stato.vista === 'mese') area.innerHTML = vistaMese(spese, mappa);
    if (stato.vista === 'anno') area.innerHTML = vistaAnno(spese, mappa);
    if (stato.vista === 'andamento') area.innerHTML = vistaAndamento(spese, categorie, mappa);
  }

  contenitore.innerHTML = `
    <div class="linguette" role="group" aria-label="Tipo di riepilogo">
      <button type="button" data-vista="mese">Mese</button>
      <button type="button" data-vista="anno">Anno</button>
      <button type="button" data-vista="andamento">Andamento</button>
    </div>
    <div id="area-riepilogo"></div>
  `;

  // Un solo "ascoltatore" per tutti i tocchi della schermata
  contenitore.onclick = (evento) => {
    const el = evento.target.closest('[data-vista], [data-sposta]');
    if (!el) return;
    if (el.dataset.vista) stato.vista = el.dataset.vista;
    if (el.dataset.sposta) {
      const passo = Number(el.dataset.sposta);
      if (stato.vista === 'mese') {
        const d = new Date(stato.anno, stato.mese + passo, 1);
        stato.anno = d.getFullYear();
        stato.mese = d.getMonth();
      } else {
        stato.anno += passo;
      }
    }
    aggiorna();
  };

  // Cambio di categoria nella vista "Andamento"
  contenitore.onchange = (evento) => {
    if (evento.target.id === 'scelta-categoria') {
      stato.categoriaId = evento.target.value;
      stato.sottocategoriaId = '';
    }
    if (evento.target.id === 'scelta-sottocategoria') stato.sottocategoriaId = evento.target.value;
    aggiorna();
  };

  aggiorna();
}


/* ---------- Vista MESE ---------- */

function vistaMese(spese, mappa) {
  const { anno, mese } = stato;
  const { dal, al } = limitiMese(anno, mese);
  const prec = limitiMese(anno, mese - 1);
  const annoScorso = limitiMese(anno - 1, mese);

  const totale = somma(spese, dal, al);
  const totPrec = somma(spese, prec.dal, prec.al);
  const totAnnoScorso = somma(spese, annoScorso.dal, annoScorso.al);

  const attuali = perCategoria(spese, dal, al);
  const passate = perCategoria(spese, annoScorso.dal, annoScorso.al);
  const segmenti = [...attuali]
    .map(([id, valore]) => ({ id, valore, nome: mappa.get(id)?.nome || 'Eliminata', colore: mappa.get(id)?.colore || '#888' }))
    .sort((a, b) => b.valore - a.valore);

  const nomePrec = `${MESI[(mese + 11) % 12]}${mese === 0 ? ` ${anno - 1}` : ''}`;

  return `
    <div class="navigazione-periodo">
      <button type="button" class="pulsante-icona" data-sposta="-1" aria-label="Mese precedente">‹</button>
      <strong>${MESI[mese]} ${anno}</strong>
      <button type="button" class="pulsante-icona" data-sposta="1" aria-label="Mese successivo">›</button>
    </div>

    <section class="scheda">
      <h2>Totale del mese</h2>
      <p class="totale-grande">${formattaEuro(totale)}</p>
      ${schedaConfronto('Rispetto al mese prima', nomePrec, totale, totPrec)}
      ${schedaConfronto('Rispetto all\'anno scorso', `${MESI[mese]} ${anno - 1}`, totale, totAnnoScorso)}
    </section>

    ${segmenti.length ? `
      <section class="scheda">
        <h2>Per categoria</h2>
        ${graficoCiambella(segmenti)}
        <table class="tabella">
          <thead><tr><th>Categoria</th><th>${MESI_BREVI[mese]} ${anno}</th><th>vs ${anno - 1}</th></tr></thead>
          <tbody>
            ${segmenti.map((s) => `
              <tr>
                <td><i class="pallino" style="background:${proteggi(s.colore)}"></i>${proteggi(mappa.get(s.id)?.icona || '')} ${proteggi(s.nome)}
                  <small>${Math.round((s.valore / totale) * 100)}%</small></td>
                <td>${formattaEuro(s.valore)}</td>
                <td>${variazione(s.valore, passate.get(s.id) || 0)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </section>` : '<div class="scheda"><p class="vuoto">Nessuna spesa in questo mese.</p></div>'}
  `;
}


/* ---------- Vista ANNO ---------- */

function vistaAnno(spese, mappa) {
  const { anno } = stato;
  const dal = `${anno}-01-01`;
  const al = `${anno}-12-31`;
  const totale = somma(spese, dal, al);
  const totPrec = somma(spese, `${anno - 1}-01-01`, `${anno - 1}-12-31`);

  // Se è l'anno in corso, confronto "alla stessa data" (1 gen → oggi)
  const annoInCorso = anno === oggi.getFullYear();
  const oggiTesto = dataInTesto(oggi);
  const stessaDataAnnoScorso = `${anno - 1}${oggiTesto.slice(4)}`;
  const totFinoAdOggi = somma(spese, dal, oggiTesto);
  const totPrecFinoAdOggi = somma(spese, `${anno - 1}-01-01`, stessaDataAnnoScorso);

  const mesiTrascorsi = annoInCorso ? oggi.getMonth() + 1 : 12;
  const valoriAnno = MESI.map((_, m) => { const l = limitiMese(anno, m); return somma(spese, l.dal, l.al); });
  const valoriPrec = MESI.map((_, m) => { const l = limitiMese(anno - 1, m); return somma(spese, l.dal, l.al); });

  const attuali = perCategoria(spese, dal, al);
  const passate = perCategoria(spese, `${anno - 1}-01-01`, `${anno - 1}-12-31`);
  const idCategorie = [...new Set([...attuali.keys(), ...passate.keys()])]
    .sort((a, b) => (attuali.get(b) || 0) - (attuali.get(a) || 0));

  return `
    <div class="navigazione-periodo">
      <button type="button" class="pulsante-icona" data-sposta="-1" aria-label="Anno precedente">‹</button>
      <strong>${anno}</strong>
      <button type="button" class="pulsante-icona" data-sposta="1" aria-label="Anno successivo">›</button>
    </div>

    <section class="scheda">
      <h2>Totale dell'anno</h2>
      <p class="totale-grande">${formattaEuro(totale)}</p>
      <p class="sottotitolo">Media mensile ${formattaEuro(Math.round(totale / mesiTrascorsi))}</p>
      ${annoInCorso ? schedaConfronto('Alla stessa data dell\'anno scorso', `1 gen–${oggi.getDate()} ${MESI_BREVI[oggi.getMonth()]} ${anno - 1}`, totFinoAdOggi, totPrecFinoAdOggi) : ''}
      ${schedaConfronto('Rispetto all\'intero anno prima', String(anno - 1), totale, totPrec)}
    </section>

    <section class="scheda">
      <h2>Mese per mese</h2>
      ${graficoBarre({
        etichette: MESI_BREVI,
        serie: [
          { nome: String(anno - 1), valori: valoriPrec, classe: 'serie-precedente' },
          { nome: String(anno), valori: valoriAnno, classe: 'serie-attuale' },
        ],
      })}
    </section>

    ${idCategorie.length ? `
      <section class="scheda">
        <h2>Categorie: ${anno} contro ${anno - 1}</h2>
        <table class="tabella">
          <thead><tr><th>Categoria</th><th>${anno}</th><th>${anno - 1}</th><th>Differenza</th></tr></thead>
          <tbody>
            ${idCategorie.map((id) => `
              <tr>
                <td>${proteggi(mappa.get(id)?.icona || '')} ${proteggi(mappa.get(id)?.nome || 'Eliminata')}</td>
                <td>${formattaEuro(attuali.get(id) || 0)}</td>
                <td>${formattaEuro(passate.get(id) || 0)}</td>
                <td>${variazione(attuali.get(id) || 0, passate.get(id) || 0)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </section>` : ''}
  `;
}


/* ---------- Vista ANDAMENTO ---------- */

function vistaAndamento(spese, categorie, mappa) {
  const categoria = mappa.get(stato.categoriaId);

  // Filtriamo le spese della categoria/sottocategoria scelta
  const filtrate = spese.filter((s) => (!stato.categoriaId || s.categoriaId === stato.categoriaId)
    && (!stato.sottocategoriaId || s.sottocategoriaId === stato.sottocategoriaId));

  // Ultimi 12 mesi (fino al mese attuale) e gli stessi 12 mesi un anno prima
  const mesi = [];
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
    mesi.push({ anno: d.getFullYear(), mese: d.getMonth() });
  }
  const valori = mesi.map(({ anno, mese }) => { const l = limitiMese(anno, mese); return somma(filtrate, l.dal, l.al); });
  const valoriPrec = mesi.map(({ anno, mese }) => { const l = limitiMese(anno - 1, mese); return somma(filtrate, l.dal, l.al); });

  const totale = valori.reduce((t, v) => t + v, 0);
  const totPrec = valoriPrec.reduce((t, v) => t + v, 0);
  const mesiConSpese = valori.filter((v) => v > 0).length;
  const massimo = Math.max(...valori);
  const meseMassimo = mesi[valori.indexOf(massimo)];

  const nomeScelta = categoria
    ? `${categoria.nome}${stato.sottocategoriaId ? ` · ${categoria.sottocategorie.find((s) => s.id === stato.sottocategoriaId)?.nome || ''}` : ''}`
    : 'Tutte le spese';

  return `
    <section class="scheda modulo">
      <div class="due-colonne">
        <select id="scelta-categoria" aria-label="Categoria">
          <option value="">Tutte le spese</option>
          ${categorie.map((c) => `<option value="${proteggi(c.id)}" ${c.id === stato.categoriaId ? 'selected' : ''}>
            ${proteggi(c.icona)} ${proteggi(c.nome)}</option>`).join('')}
        </select>
        <select id="scelta-sottocategoria" aria-label="Sottocategoria" ${categoria?.sottocategorie.length ? '' : 'disabled'}>
          <option value="">Tutte</option>
          ${(categoria?.sottocategorie || []).map((s) => `<option value="${proteggi(s.id)}"
            ${s.id === stato.sottocategoriaId ? 'selected' : ''}>${proteggi(s.nome)}</option>`).join('')}
        </select>
      </div>
    </section>

    <section class="scheda">
      <h2>${proteggi(nomeScelta)} · ultimi 12 mesi</h2>
      <p class="totale-grande">${formattaEuro(totale)}</p>
      <p class="sottotitolo">
        Media ${formattaEuro(mesiConSpese ? Math.round(totale / 12) : 0)} al mese
        ${massimo ? ` · mese più caro: ${MESI[meseMassimo.mese]} ${meseMassimo.anno} (${formattaEuro(massimo)})` : ''}
      </p>
      ${schedaConfronto('Rispetto ai 12 mesi precedenti', 'un anno prima', totale, totPrec)}
      ${graficoBarre({
        etichette: mesi.map(({ mese }) => MESI_BREVI[mese]),
        serie: [
          { nome: 'Anno prima', valori: valoriPrec, classe: 'serie-precedente' },
          { nome: 'Ultimi 12 mesi', valori, classe: 'serie-attuale' },
        ],
      })}
    </section>
  `;
}
