/* ==========================================================
   SCHERMATA: HOME
   ----------------------------------------------------------
   Il "cruscotto" che vedi appena apri l'app:
   - promemoria del backup (se è passato troppo tempo);
   - il bilancio del mese: entrate − spese − investito = rimasto;
   - quanto hai speso questo mese, diviso per categoria,
     e il confronto con il mese scorso (solo le spese:
     entrate e investimenti sono a parte);
   - le scadenze in arrivo o già passate, con i pulsanti
     "Registra" e "Salta";
   - le ultime 5 spese inserite.
   ========================================================== */

import { speseTraDate, ultimeSpese, leggiTutti } from '../db.js';
import { mappaCategorie } from '../servizi/categorie.js';
import { prossimeScadenze, descriviGiorni, segnaComePagata } from '../servizi/ricorrenze.js';
import { giorniDallUltimoBackup, GIORNI_PROMEMORIA_BACKUP } from '../servizi/backup.js';
import { rigaSpesa } from '../componenti.js';
import { bilancio, diTipo, totale as somma } from '../servizi/bilancio.js';
import {
  formattaEuro, formattaData, limitiDelMese, nomeMese, proteggi, mostraAvviso,
} from '../utils.js';

export const titolo = 'Home';


export async function disegna(contenitore) {
  /* ---------- 1. Dati ---------- */
  const categorie = await mappaCategorie();
  const adesso = new Date();
  const { dal, al } = limitiDelMese(adesso);
  const movimentiDelMese = await speseTraDate(dal, al);
  const speseDelMese = diTipo(movimentiDelMese, 'spesa');
  const conti = bilancio(movimentiDelMese);
  const ultime = await ultimeSpese(5);
  const scadenze = await prossimeScadenze(30);
  const giorniBackup = await giorniDallUltimoBackup();
  const totaleSpese = (await leggiTutti('spese')).length;

  const totale = somma(speseDelMese);

  // Confronto con lo STESSO PERIODO del mese scorso (dal 1° allo stesso giorno),
  // così a metà mese il confronto è "alla pari"
  const meseScorso = limitiDelMese(new Date(adesso.getFullYear(), adesso.getMonth() - 1, 1));
  const giornoOggi = String(Math.min(adesso.getDate(), Number(meseScorso.al.slice(8)))).padStart(2, '0');
  const speseMeseScorso = await speseTraDate(meseScorso.dal, `${meseScorso.al.slice(0, 8)}${giornoOggi}`);
  const totaleMeseScorso = somma(diTipo(speseMeseScorso, 'spesa'));

  // Totale per categoria, dalla più costosa
  const perCategoria = {};
  for (const s of speseDelMese) {
    perCategoria[s.categoriaId] = (perCategoria[s.categoriaId] || 0) + s.importo;
  }
  const righeCategorie = Object.entries(perCategoria)
    .map(([id, importo]) => ({ categoria: categorie.get(id), importo }))
    .sort((a, b) => b.importo - a.importo);

  // Promemoria backup: mai fatto (con almeno 5 spese) o troppo vecchio
  const serveBackup = (giorniBackup === null && totaleSpese >= 5)
    || (giorniBackup !== null && giorniBackup >= GIORNI_PROMEMORIA_BACKUP);


  /* ---------- 2. Disegno ---------- */
  contenitore.innerHTML = `
    ${serveBackup ? `
      <a href="#/backup" class="scheda avviso-backup">
        💾 <strong>${giorniBackup === null ? 'Non hai ancora fatto un backup' : `Ultimo backup ${giorniBackup} giorni fa`}</strong><br>
        <span>Tocca qui per salvarlo su iCloud Drive.</span>
      </a>` : ''}

    <section class="scheda">
      <h2>Bilancio di ${proteggi(nomeMese(adesso))}</h2>
      ${conti.entrate || conti.investito ? `
        <dl class="bilancio">
          <dt>💰 Entrate</dt><dd class="importo-entrata">+${formattaEuro(conti.entrate)}</dd>
          <dt>💸 Spese</dt><dd>${conti.spese ? "−" : ""}${formattaEuro(conti.spese)}</dd>
          <dt>📈 Investito</dt><dd class="importo-investimento">${conti.investito ? "−" : ""}${formattaEuro(conti.investito)}</dd>
          <dt class="riga-totale">Rimasto</dt>
          <dd class="riga-totale ${conti.rimasto < 0 ? 'in-aumento' : ''}">${formattaEuro(conti.rimasto)}</dd>
        </dl>
        ${conti.percentualeRisparmio !== null ? `<p class="sottotitolo">Hai tenuto da parte il
          <strong>${conti.percentualeRisparmio}%</strong> delle entrate (investito + rimasto)</p>` : ''}` : `
        <p class="vuoto">Aggiungi lo stipendio per vedere quanto ti rimane:<br>
          <a href="#/nuova?tipo=entrata">＋ Nuova entrata</a></p>`}
    </section>

    <section class="scheda">
      <h2>Speso a ${proteggi(nomeMese(adesso))}</h2>
      <p class="totale-grande">${formattaEuro(totale)}</p>
      <p class="sottotitolo">
        ${speseDelMese.length} spes${speseDelMese.length === 1 ? 'a' : 'e'}
        ${totaleMeseScorso ? ` · ${confronto(totale, totaleMeseScorso)} rispetto allo stesso periodo del mese scorso` : ''}
      </p>

      ${righeCategorie.length ? `
        <ul class="barre-categorie">
          ${righeCategorie.map(({ categoria, importo }) => `
            <li>
              <div class="riga">
                <span>${proteggi(categoria?.icona || '❔')} ${proteggi(categoria?.nome || 'Categoria eliminata')}</span>
                <strong>${formattaEuro(importo)}</strong>
              </div>
              <div class="barra">
                <div style="width:${Math.round((importo / totale) * 100)}%;
                            background:${proteggi(categoria?.colore || '#888')}"></div>
              </div>
            </li>`).join('')}
        </ul>` : ''}
    </section>

    <section class="scheda">
      <h2>Prossime scadenze</h2>
      ${scadenze.length ? `
        <ul class="elenco-scadenze">
          ${scadenze.map((r) => `
            <li class="${r.giorniMancanti < 0 ? 'in-ritardo' : ''}">
              <span class="icona" aria-hidden="true">${proteggi(categorie.get(r.categoriaId)?.icona || '🔁')}</span>
              <span class="testi">
                <span class="titolo">${proteggi(r.nome)}${r.importo ? ` · ${formattaEuro(r.importo)}` : ''}</span>
                <span class="dettaglio">${formattaData(r.prossimaScadenza)} · ${descriviGiorni(r.giorniMancanti)}
                  ${r.tipo === 'automatica' ? ' · automatica' : ''}</span>
              </span>
              ${r.tipo === 'promemoria' ? `
                <span class="azioni-scadenza">
                  <a href="#/nuova?ricorrenza=${r.id}" class="pulsante piccolo">Registra</a>
                  <button type="button" class="pulsante-testo" data-salta="${r.id}">Salta</button>
                </span>` : ''}
            </li>`).join('')}
        </ul>` : `
        <p class="vuoto">Nessuna scadenza nei prossimi 30 giorni.</p>
        <p class="vuoto"><a href="#/ricorrenze">Gestisci spese ricorrenti</a></p>`}
    </section>

    <section class="scheda">
      <h2>Ultime spese</h2>
      ${ultime.length ? `
        <ul class="elenco-spese">
          ${ultime.map((s) => rigaSpesa(s, categorie.get(s.categoriaId))).join('')}
        </ul>
        <p class="vuoto"><a href="#/storico">Vedi tutto lo storico ›</a></p>` : `
        <p class="vuoto">Nessuna spesa ancora.<br>Tocca <strong>＋</strong> per inserire la prima.</p>`}
    </section>
  `;

  // "Salta": passa alla scadenza successiva senza registrare la spesa
  contenitore.onclick = async (evento) => {
    const id = evento.target.closest('[data-salta]')?.dataset.salta;
    if (!id) return;
    const r = scadenze.find((s) => String(s.id) === id);
    if (!confirm(`Saltare la scadenza "${r.nome}" del ${formattaData(r.prossimaScadenza)}?\nNon verrà registrata nessuna spesa.`)) return;
    const { giorniMancanti, ...ricorrenza } = r;
    await segnaComePagata(ricorrenza);
    mostraAvviso('Scadenza saltata');
    await disegna(contenitore);
  };
}

/** "▲ 12%" oppure "▼ 5%" (in rosso se spendi di più) */
function confronto(attuale, precedente) {
  const differenza = Math.round(((attuale - precedente) / precedente) * 100);
  if (differenza === 0) return '= uguale';
  const classe = differenza > 0 ? 'in-aumento' : 'in-calo';
  return `<span class="${classe}">${differenza > 0 ? '▲' : '▼'} ${Math.abs(differenza)}%</span>`;
}
