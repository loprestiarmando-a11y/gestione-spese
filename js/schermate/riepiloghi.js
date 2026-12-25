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
   - scegli una categoria (o sottocategoria, es. "Luce", oppure
     "Stipendio") e vedi gli ultimi 12 mesi confrontati con i
     12 mesi precedenti.

   ENTRATE E INVESTIMENTI
   Le "spese" di tutti i calcoli sono solo i movimenti di tipo
   spesa. Entrate e investimenti compaiono nel BILANCIO
   (entrate − spese − investito = rimasto) e nei loro confronti.
   Per le entrate un aumento è una buona notizia: i colori
   dei confronti sono invertiti (verde se aumentano).
   ========================================================== */

import { leggiTutti } from '../db.js';
import { caricaCategorie } from '../servizi/categorie.js';
import { graficoBarre, graficoCiambella } from '../servizi/grafici.js';
import { formattaEuro, formattaEuroTondo, dataInTesto, proteggi } from '../utils.js';
import { TIPI_MOVIMENTO, tipoDi } from '../dati-iniziali.js';
import { bilancio, diTipo } from '../servizi/bilancio.js';
import { scostamenti } from '../servizi/budget.js';
import { bollo } from '../componenti.js';
import { icona } from '../icone.js';

export const titolo = 'Riepiloghi';

const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio',
  'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

// Stato della schermata (resta in memoria mentre l'app è aperta)
let oggi = new Date(); // aggiornata a ogni apertura della schermata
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
 * Riquadro di confronto: "+45,00 € +12%".
 * In rosso se spendi di più, in verde se spendi di meno.
 */
function variazione(attuale, precedente, aumentoPositivo = false, formato = formattaEuro) {
  if (!precedente && !attuale) return '<span class="variazione">—</span>';
  if (!precedente) return '<span class="variazione">nuovo</span>';
  const diff = attuale - precedente;
  const perc = Math.round((diff / precedente) * 100);
  if (diff === 0) return '<span class="variazione">= uguale</span>';
  // Spese: aumento = rosso. Entrate (aumentoPositivo): aumento = verde.
  const classe = (diff > 0) !== aumentoPositivo ? 'in-aumento' : 'in-calo';
  const segno = diff > 0 ? '+' : '−';
  return `<span class="variazione ${classe}">${segno}${formato(Math.abs(diff))}
    <small>${segno}${Math.abs(perc)}%</small></span>`;
}

/** Data del primo movimento: prima di allora non c'è niente con cui confrontarsi. */
function primaData(movimenti) {
  return movimenti.reduce((min, m) => (m.data < min ? m.data : min), '9999');
}

/**
 * Media mensile vera: conta i mesi dal primo movimento in poi e lascia
 * fuori quello in corso (è a metà), a meno che sia l'unico.
 * @param {string[]} mesi  "AAAA-MM", uno per ogni valore
 */
function mediaMensile(valori, mesi, inizio) {
  const attuale = dataInTesto(oggi).slice(0, 7);
  let voci = valori.map((v, i) => [mesi[i], v]).filter(([m]) => m >= inizio.slice(0, 7) && m <= attuale);
  if (voci.length > 1) voci = voci.filter(([m]) => m !== attuale);
  return voci.length ? Math.round(voci.reduce((t, [, v]) => t + v, 0) / voci.length) : 0;
}

/** Una scheda con il confronto tra due periodi. */
function schedaConfronto(etichetta, nomePrecedente, attuale, precedente, aumentoPositivo = false) {
  return `
    <div class="confronto">
      <span class="etichetta">${etichetta}</span>
      <span class="valore">${formattaEuro(precedente)} <small>${proteggi(nomePrecedente)}</small></span>
      ${variazione(attuale, precedente, aumentoPositivo)}
    </div>`;
}

/** Movimenti compresi tra due date. */
function traDate(movimenti, dal, al) {
  return movimenti.filter((m) => m.data >= dal && m.data <= al);
}

/**
 * Scheda del bilancio di un periodo:
 * entrate − spese − investito = rimasto, e quanto hai tenuto da parte.
 */
function schedaBilancio(titoloScheda, movimenti, inCorso) {
  const c = bilancio(movimenti);
  // Periodo in corso senza entrate: lo stipendio deve ancora arrivare, non sei "in rosso"
  if (!c.entrate && (inCorso || !c.investito)) {
    return `
      <section class="scheda">
        <h2>${titoloScheda}</h2>
        <p class="vuoto">Nessuna entrata registrata${inCorso ? ', per ora' : ' in questo periodo'}.<br>
          <a href="#/nuova?tipo=entrata">Aggiungi un'entrata</a></p>
      </section>`;
  }
  return `
    <section class="scheda">
      <h2>${titoloScheda}</h2>
      <dl class="bilancio">
        <dt>Entrate</dt><dd class="importo-entrata">+${formattaEuro(c.entrate)}</dd>
        <dt>Spese</dt><dd>${c.spese ? "−" : ""}${formattaEuro(c.spese)}</dd>
        <dt>Investito</dt><dd class="importo-investimento">${c.investito ? "−" : ""}${formattaEuro(c.investito)}</dd>
        <dt class="riga-totale">Rimasto</dt>
        <dd class="riga-totale ${c.rimasto < 0 ? 'in-aumento' : ''}">${formattaEuro(c.rimasto)}</dd>
      </dl>
      ${c.percentualeRisparmio !== null ? `<p class="sottotitolo">Tenuto da parte (investito + rimasto):
        <strong>${c.percentualeRisparmio}%</strong> delle entrate</p>` : ''}
    </section>`;
}


/* ---------- Disegno ---------- */

export async function disegna(contenitore) {
  // Se guardavi il mese in corso e intanto è cambiato, passiamo a quello nuovo
  const eraInCorso = stato.anno === oggi.getFullYear() && stato.mese === oggi.getMonth();
  oggi = new Date();
  if (eraInCorso) Object.assign(stato, { anno: oggi.getFullYear(), mese: oggi.getMonth() });
  // "movimenti" = tutto; "spese" = solo i movimenti di tipo spesa
  const movimenti = await leggiTutti('spese');
  const spese = diTipo(movimenti, 'spesa');
  const categorie = await caricaCategorie();
  const mappa = new Map(categorie.map((c) => [c.id, c]));

  /** Ridisegna solo la parte sotto le linguette. */
  function aggiorna() {
    contenitore.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === stato.vista)));
    const area = contenitore.querySelector('#area-riepilogo');
    if (!movimenti.length) {
      area.innerHTML = '<div class="scheda"><p class="vuoto">Inserisci qualche movimento per vedere i riepiloghi.</p></div>';
      return;
    }
    if (stato.vista === 'mese') area.innerHTML = vistaMese(movimenti, spese, mappa);
    if (stato.vista === 'anno') area.innerHTML = vistaAnno(movimenti, spese, mappa);
    if (stato.vista === 'andamento') area.innerHTML = vistaAndamento(movimenti, categorie, mappa);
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
    // I pulsanti sono stati ridisegnati: chi usa la tastiera resta su quello premuto
    if (el.dataset.sposta) contenitore.querySelector(`[data-sposta="${el.dataset.sposta}"]`)?.focus();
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

function vistaMese(movimenti, spese, mappa) {
  const { anno, mese } = stato;
  const { dal, al } = limitiMese(anno, mese);
  const prec = limitiMese(anno, mese - 1);
  const annoScorso = limitiMese(anno - 1, mese);

  const totale = somma(spese, dal, al);
  const totPrec = somma(spese, prec.dal, prec.al);

  // Mese in corso: il confronto giusto è con gli stessi giorni del mese prima
  const inCorso = anno === oggi.getFullYear() && mese === oggi.getMonth();
  const ultimoGiornoPrec = Number(prec.al.slice(8));
  const stessaData = `${prec.al.slice(0, 8)}${String(Math.min(oggi.getDate(), ultimoGiornoPrec)).padStart(2, '0')}`;
  const daNotare = scostamenti(spese, dal.slice(0, 7));
  const totAnnoScorso = somma(spese, annoScorso.dal, annoScorso.al);

  const attuali = perCategoria(spese, dal, al);
  const passate = perCategoria(spese, annoScorso.dal, annoScorso.al);
  const segmenti = [...attuali]
    .map(([id, valore]) => ({ id, valore, nome: mappa.get(id)?.nome || 'Eliminata', colore: mappa.get(id)?.colore || '#888' }))
    .sort((a, b) => b.valore - a.valore);

  const inizio = primaData(movimenti);
  const haMesePrima = inizio <= prec.al;
  const haAnnoScorso = inizio <= annoScorso.al;

  const nomePrec = `${MESI[(mese + 11) % 12]}${mese === 0 ? ` ${anno - 1}` : ''}`;

  // Entrate del mese e confronti (es. lo stipendio)
  const entrate = diTipo(movimenti, 'entrata');
  const entrateMese = somma(entrate, dal, al);
  const entratePrec = somma(entrate, prec.dal, prec.al);
  const entrateAnnoScorso = somma(entrate, annoScorso.dal, annoScorso.al);

  return `
    <div class="navigazione-periodo">
      <button type="button" class="pulsante-icona" data-sposta="-1" aria-label="Mese precedente">${icona('indietro')}</button>
      <strong>${MESI[mese]} ${anno}</strong>
      <button type="button" class="pulsante-icona" data-sposta="1" aria-label="Mese successivo">${icona('avanti')}</button>
    </div>

    <div class="colonne"><div class="colonna">
    ${schedaBilancio('Bilancio del mese', traDate(movimenti, dal, al), inCorso)}

    ${entrateMese || (!inCorso && (entratePrec || entrateAnnoScorso)) ? `
      <section class="scheda">
        <h2>Entrate del mese</h2>
        <p class="totale-grande importo-entrata">${formattaEuro(entrateMese)}</p>
        ${haMesePrima ? schedaConfronto('Rispetto al mese prima', nomePrec, entrateMese, entratePrec, true) : ''}
        ${haAnnoScorso ? schedaConfronto('Rispetto all\'anno scorso', `${MESI[mese]} ${anno - 1}`, entrateMese, entrateAnnoScorso, true) : ''}
      </section>` : ''}

    <section class="scheda">
      <h2>Spese del mese</h2>
      <p class="totale-grande">${formattaEuro(totale)}</p>
      ${inCorso && haMesePrima ? schedaConfronto('Alla stessa data del mese prima', `1–${Number(stessaData.slice(8))} ${MESI_BREVI[(mese + 11) % 12]}`,
        somma(spese, dal, dataInTesto(oggi)), somma(spese, prec.dal, stessaData)) : ''}
      ${haMesePrima ? schedaConfronto('Rispetto a tutto il mese prima', nomePrec, totale, totPrec) : ''}
      ${haAnnoScorso ? schedaConfronto('Rispetto all\'anno scorso', `${MESI[mese]} ${anno - 1}`, totale, totAnnoScorso) : ''}
    </section>

    </div><div class="colonna">
    ${daNotare.length ? `
      <section class="scheda">
        <h2>Fuori dal solito</h2>
        <ul class="osservazioni">
          ${daNotare.map((v) => `
            <li>${bollo(mappa.get(v.categoriaId))}
              <span><strong>${proteggi(mappa.get(v.categoriaId)?.nome || 'Eliminata')}</strong>:
                <span class="${v.differenza > 0 ? 'in-aumento' : 'in-calo'}">${formattaEuroTondo(Math.abs(v.differenza))} in ${v.differenza > 0 ? 'più' : 'meno'}</span>
                ${v.media ? `della tua media (${formattaEuroTondo(v.media)})` : 'del solito: nei mesi prima non c\'era'}${inCorso && v.differenza < 0 ? ', per ora' : ''}</span></li>`).join('')}
        </ul>
      </section>` : ''}

    ${segmenti.length ? `
      <section class="scheda">
        <h2>Per categoria</h2>
        ${graficoCiambella(segmenti)}
        <table class="tabella">
          <thead><tr><th>Categoria</th><th>${MESI_BREVI[mese]} ${anno}</th>${haAnnoScorso ? `<th>vs ${anno - 1}</th>` : ''}</tr></thead>
          <tbody>
            ${segmenti.map((s) => `
              <tr>
                <td><i class="pallino" style="background:${proteggi(s.colore)}"></i><a href="#/storico?categoria=${encodeURIComponent(s.id)}&dal=${dal}&al=${al}">${proteggi(s.nome)}</a>
                  <small>${Math.round((s.valore / totale) * 100)}%</small></td>
                <td>${formattaEuro(s.valore)}</td>
                ${haAnnoScorso ? `<td>${variazione(s.valore, passate.get(s.id) || 0)}</td>` : ''}
              </tr>`).join('')}
          </tbody>
        </table>
      </section>` : '<div class="scheda"><p class="vuoto">Nessuna spesa in questo mese.</p></div>'}
    </div></div>
  `;
}


/* ---------- Vista ANNO ---------- */

function vistaAnno(movimenti, spese, mappa) {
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

  const inizio = primaData(movimenti);
  const haAnnoPrima = inizio < dal;
  const chiaviMesi = MESI.map((_, m) => `${anno}-${String(m + 1).padStart(2, '0')}`);
  // Senza dati dell'anno prima, la sua serie sarebbe una fila di zeri
  const contro = (precedente, attuale) => (haAnnoPrima ? [precedente, attuale] : [attuale]);
  const valoriAnno = MESI.map((_, m) => { const l = limitiMese(anno, m); return somma(spese, l.dal, l.al); });
  const valoriPrec = MESI.map((_, m) => { const l = limitiMese(anno - 1, m); return somma(spese, l.dal, l.al); });

  // Entrate mese per mese: quest'anno contro l'anno prima
  const entrate = diTipo(movimenti, 'entrata');
  const entrateAnno = MESI.map((_, m) => { const l = limitiMese(anno, m); return somma(entrate, l.dal, l.al); });
  const entratePrec = MESI.map((_, m) => { const l = limitiMese(anno - 1, m); return somma(entrate, l.dal, l.al); });
  const totEntrate = entrateAnno.reduce((t, v) => t + v, 0);
  const totEntratePrec = entratePrec.reduce((t, v) => t + v, 0);
  const mesiConEntrate = entrateAnno.filter((v) => v > 0).length;

  const attuali = perCategoria(spese, dal, al);
  const passate = perCategoria(spese, `${anno - 1}-01-01`, `${anno - 1}-12-31`);
  const idCategorie = [...new Set([...attuali.keys(), ...passate.keys()])]
    .sort((a, b) => (attuali.get(b) || 0) - (attuali.get(a) || 0));

  return `
    <div class="navigazione-periodo">
      <button type="button" class="pulsante-icona" data-sposta="-1" aria-label="Anno precedente">${icona('indietro')}</button>
      <strong>${anno}</strong>
      <button type="button" class="pulsante-icona" data-sposta="1" aria-label="Anno successivo">${icona('avanti')}</button>
    </div>

    <div class="colonne"><div class="colonna">
    ${schedaBilancio(`Bilancio ${anno}`, traDate(movimenti, dal, al), annoInCorso)}

    ${totEntrate || totEntratePrec ? `
      <section class="scheda">
        <h2>Entrate ${anno}</h2>
        <p class="totale-grande importo-entrata">${formattaEuro(totEntrate)}</p>
        <p class="sottotitolo">Media ${formattaEuro(mesiConEntrate ? Math.round(totEntrate / mesiConEntrate) : 0)}
          nei mesi con entrate</p>
        ${haAnnoPrima ? schedaConfronto('Rispetto all\'anno prima', String(anno - 1), totEntrate, totEntratePrec, true) : ''}
        ${graficoBarre({
          descrizione: `Entrate mese per mese nel ${anno}`,
          conTabella: false, // c'è già qui sotto
          etichette: MESI_BREVI,
          serie: contro(
            { nome: String(anno - 1), valori: entratePrec, classe: 'serie-precedente' },
            { nome: String(anno), valori: entrateAnno, classe: 'serie-entrate' },
          ),
        })}
        <table class="tabella">
          <thead><tr><th>Mese</th><th>${anno}</th>${haAnnoPrima ? `<th>${anno - 1}</th><th>Diff.</th>` : ''}</tr></thead>
          <tbody>
            ${MESI.map((nome, m) => (entrateAnno[m] || entratePrec[m] ? `
              <tr>
                <td>${nome}</td>
                <td>${formattaEuroTondo(entrateAnno[m])}</td>
                ${haAnnoPrima ? `<td>${formattaEuroTondo(entratePrec[m])}</td>
                <td>${variazione(entrateAnno[m], entratePrec[m], true, formattaEuroTondo)}</td>` : ''}
              </tr>` : '')).join('')}
          </tbody>
        </table>
      </section>` : ''}
    </div><div class="colonna">

    ${totEntrate || totEntratePrec ? `
      <section class="scheda">
        <h2>Entrate e spese mese per mese</h2>
        ${graficoBarre({
          descrizione: `Entrate e spese mese per mese nel ${anno}`,
          etichette: MESI_BREVI,
          serie: [
            { nome: 'Entrate', valori: entrateAnno, classe: 'serie-entrate' },
            { nome: 'Spese', valori: valoriAnno, classe: 'serie-spese' },
          ],
        })}
      </section>` : ''}

    <section class="scheda">
      <h2>Spese ${anno}</h2>
      <p class="totale-grande">${formattaEuro(totale)}</p>
      <p class="sottotitolo">Media mensile ${formattaEuro(mediaMensile(valoriAnno, chiaviMesi, inizio))}</p>
      ${annoInCorso && haAnnoPrima ? schedaConfronto('Alla stessa data dell\'anno scorso', `1 gen–${oggi.getDate()} ${MESI_BREVI[oggi.getMonth()]} ${anno - 1}`, totFinoAdOggi, totPrecFinoAdOggi) : ''}
      ${haAnnoPrima ? schedaConfronto('Rispetto all\'intero anno prima', String(anno - 1), totale, totPrec) : ''}
    </section>

    <section class="scheda">
      <h2>Spese mese per mese</h2>
      ${graficoBarre({
        descrizione: `Spese mese per mese nel ${anno}`,
        etichette: MESI_BREVI,
        serie: contro(
          { nome: String(anno - 1), valori: valoriPrec, classe: 'serie-precedente' },
          { nome: String(anno), valori: valoriAnno, classe: 'serie-attuale' },
        ),
      })}
    </section>

    ${idCategorie.length ? `
      <section class="scheda">
        <h2>Categorie: ${anno}${haAnnoPrima ? ` contro ${anno - 1}` : ''}</h2>
        <table class="tabella">
          <thead><tr><th>Categoria</th><th>${anno}</th>${haAnnoPrima ? `<th>${anno - 1}</th><th>Diff.</th>` : ''}</tr></thead>
          <tbody>
            ${idCategorie.map((id) => `
              <tr>
                <td><a href="#/storico?categoria=${encodeURIComponent(id)}&dal=${dal}&al=${al}">${proteggi(mappa.get(id)?.nome || 'Eliminata')}</a></td>
                <td>${formattaEuroTondo(attuali.get(id) || 0)}</td>
                ${haAnnoPrima ? `<td>${formattaEuroTondo(passate.get(id) || 0)}</td>
                <td>${variazione(attuali.get(id) || 0, passate.get(id) || 0, false, formattaEuroTondo)}</td>` : ''}
              </tr>`).join('')}
          </tbody>
        </table>
      </section>` : ''}
    </div></div>
  `;
}


/* ---------- Vista ANDAMENTO ---------- */

function vistaAndamento(movimenti, categorie, mappa) {
  // La scelta può essere una categoria oppure "tutto un tipo"
  // (valori 'tipo:spesa', 'tipo:entrata', 'tipo:investimento')
  const scelta = stato.categoriaId || 'tipo:spesa';
  const tipoScelto = scelta.startsWith('tipo:') ? scelta.slice(5) : null;
  const categoria = tipoScelto ? null : mappa.get(scelta);
  const tipoMovimenti = tipoScelto || tipoDi(categoria);
  const aumentoPositivo = tipoMovimenti !== 'spesa'; // entrate e investimenti: aumento = bene

  // Filtriamo i movimenti della scelta fatta
  const filtrate = movimenti.filter((s) => (tipoScelto
    ? tipoDi(s) === tipoScelto
    : s.categoriaId === scelta && (!stato.sottocategoriaId || s.sottocategoriaId === stato.sottocategoriaId)));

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
  const inizio = primaData(movimenti);
  const chiaviMesi = mesi.map(({ anno, mese }) => `${anno}-${String(mese + 1).padStart(2, '0')}`);
  const haAnnoPrima = inizio.slice(0, 7) < chiaviMesi[0];
  const massimo = Math.max(...valori);
  const meseMassimo = mesi[valori.indexOf(massimo)];

  const NOMI_TIPI = { spesa: 'Tutte le spese', entrata: 'Tutte le entrate', investimento: 'Tutti gli investimenti' };
  const nomeScelta = categoria
    ? `${categoria.nome}${stato.sottocategoriaId ? ` · ${categoria.sottocategorie.find((s) => s.id === stato.sottocategoriaId)?.nome || ''}` : ''}`
    : NOMI_TIPI[tipoMovimenti];

  return `
    <section class="scheda modulo">
      <div class="due-colonne">
        <select id="scelta-categoria" aria-label="Categoria">
          ${TIPI_MOVIMENTO.map((t) => `<optgroup label="${t.nome}">
            <option value="tipo:${t.id}" ${scelta === `tipo:${t.id}` ? 'selected' : ''}>${NOMI_TIPI[t.id]}</option>
            ${categorie.filter((c) => tipoDi(c) === t.id).map((c) => `<option value="${proteggi(c.id)}"
              ${c.id === scelta ? 'selected' : ''}>${proteggi(c.icona)} ${proteggi(c.nome)}</option>`).join('')}
          </optgroup>`).join('')}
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
        Media ${formattaEuro(mediaMensile(valori, chiaviMesi, inizio))} al mese
        ${massimo ? ` · mese più alto: ${MESI[meseMassimo.mese]} ${meseMassimo.anno} (${formattaEuro(massimo)})` : ''}
      </p>
      ${haAnnoPrima ? schedaConfronto('Rispetto ai 12 mesi precedenti', 'un anno prima', totale, totPrec, aumentoPositivo) : ''}
      ${graficoBarre({
        descrizione: `${nomeScelta}: ultimi 12 mesi`,
        etichette: mesi.map(({ mese }) => MESI_BREVI[mese]),
        serie: [
          ...(haAnnoPrima ? [{ nome: 'Anno prima', valori: valoriPrec, classe: 'serie-precedente' }] : []),
          { nome: 'Ultimi 12 mesi', valori, classe: { entrata: 'serie-entrate', investimento: 'serie-investimenti' }[tipoMovimenti] || 'serie-attuale' },
        ],
      })}
    </section>
  `;
}
