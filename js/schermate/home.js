/* ==========================================================
   SCHERMATA: HOME
   ----------------------------------------------------------
   Il "cruscotto" che vedi appena apri l'app:
   - il quadro del mese: quanto hai speso, a che punto è il
     budget, entrate − spese − investito = rimasto;
   - i movimenti che inserisci più spesso, da ripetere al volo;
   - le scadenze in arrivo o già passate, con i pulsanti
     "Registra" e "Salta";
   - il ritmo del mese: spesa giorno per giorno contro il mese
     scorso, con la previsione a fine mese;
   - le categorie più costose e i budget per categoria;
   - gli ultimi movimenti;
   - promemoria del backup (se è passato troppo tempo).
   ========================================================== */

import { leggiTutti, salva, confrontaSpeseRecentiPrima } from '../db.js';
import { mappaCategorie } from '../servizi/categorie.js';
import { prossimeScadenze, descriviGiorni, segnaComePagata } from '../servizi/ricorrenze.js';
import { giorniDallUltimoBackup, GIORNI_PROMEMORIA_BACKUP } from '../servizi/backup.js';
import { rigaSpesa, bollo } from '../componenti.js';
import { bilancio, diTipo, totale as somma } from '../servizi/bilancio.js';
import {
  leggiBudget, statoBudget, giorniRimasti, previsioneFineMese, cumulata, movimentiFrequenti,
} from '../servizi/budget.js';
import { graficoLinee } from '../servizi/grafici.js';
import { icona } from '../icone.js';
import {
  formattaEuro, formattaEuroTondo, formattaDataBreve, limitiDelMese, nomeMese, proteggi, mostraAvviso, oggi,
} from '../utils.js';

export const titolo = 'Home';


export async function disegna(contenitore) {
  /* ---------- 1. Dati ---------- */
  const [categorie, tutti, scadenze, ricorrenze, budget, giorniBackup] = await Promise.all([
    mappaCategorie(), leggiTutti('spese'), prossimeScadenze(30), leggiTutti('ricorrenze'),
    leggiBudget(), giorniDallUltimoBackup(),
  ]);

  if (!tutti.length && !ricorrenze.length) {
    contenitore.onclick = null;
    contenitore.innerHTML = primoAvvio();
    return;
  }

  const adesso = new Date();
  const { dal, al } = limitiDelMese(adesso);
  const movimentiDelMese = tutti.filter((m) => m.data >= dal && m.data <= al);
  const spese = diTipo(tutti, 'spesa');
  const speseDelMese = diTipo(movimentiDelMese, 'spesa');
  const conti = bilancio(movimentiDelMese);
  const ultime = [...tutti].sort(confrontaSpeseRecentiPrima).slice(0, 6);

  // Confronto con lo STESSO PERIODO del mese scorso (dal 1° allo stesso giorno),
  // così a metà mese il confronto è "alla pari"
  const meseScorso = limitiDelMese(new Date(adesso.getFullYear(), adesso.getMonth() - 1, 1));
  const giornoOggi = String(Math.min(adesso.getDate(), Number(meseScorso.al.slice(8)))).padStart(2, '0');
  const stessoGiorno = `${meseScorso.al.slice(0, 8)}${giornoOggi}`;
  const totaleMeseScorso = somma(spese.filter((s) => s.data >= meseScorso.dal && s.data <= stessoGiorno));

  // Totale per categoria, dalla più costosa
  const perCategoria = {};
  for (const s of speseDelMese) perCategoria[s.categoriaId] = (perCategoria[s.categoriaId] || 0) + s.importo;
  const righeCategorie = Object.entries(perCategoria).sort((a, b) => b[1] - a[1]);

  const previsione = previsioneFineMese(
    spese,
    ricorrenze.filter((r) => r.attiva && (categorie.get(r.categoriaId)?.tipo || 'spesa') === 'spesa'),
    oggi(),
  );
  const frequenti = movimentiFrequenti(tutti, oggi());

  // Promemoria backup: mai fatto (con almeno 5 movimenti) o troppo vecchio
  const serveBackup = (giorniBackup === null && tutti.length >= 5)
    || (giorniBackup !== null && giorniBackup >= GIORNI_PROMEMORIA_BACKUP);

  const parametriMese = `dal=${dal}&al=${al}`;


  /* ---------- 2. Disegno ---------- */
  contenitore.innerHTML = `
    <div class="colonne">
      <div class="colonna">
        ${quadroDelMese({ adesso, conti, budget, totaleMeseScorso })}

        ${frequenti.length ? `
          <nav class="rapidi" aria-label="Ripeti un movimento frequente">
            <ul>${frequenti.map((m) => `
              <li><a class="chip" href="#/nuova?copia=${m.id}">
                <span aria-hidden="true">${proteggi(categorie.get(m.categoriaId)?.icona || '➕')}</span>
                ${proteggi(m.descrizione || m.fornitore)}</a></li>`).join('')}
            </ul>
          </nav>` : ''}

        ${serveBackup ? `
          <a href="#/backup" class="promemoria">
            ${icona('backup')}
            <span class="testi"><strong>${giorniBackup === null ? 'Non hai ancora fatto un backup' : `Ultimo backup ${giorniBackup} giorni fa`}</strong>
              <small>Salvalo su iCloud Drive: i dati esistono solo qui.</small></span>
            ${icona('avanti')}
          </a>` : ''}

        <section class="scheda">
          <div class="testata"><h2>Prossime scadenze</h2><a href="#/ricorrenze">Gestisci</a></div>
          ${scadenze.length ? `
            <ul class="elenco-scadenze">
              ${scadenze.map((r) => rigaScadenza(r, categorie.get(r.categoriaId))).join('')}
            </ul>` : '<p class="vuoto">Nessuna scadenza nei prossimi 30 giorni.</p>'}
        </section>

        <section class="scheda">
          <div class="testata"><h2>Ultimi movimenti</h2><a href="#/storico">Vedi tutti</a></div>
          <ul class="elenco-spese">
            ${ultime.map((s) => rigaSpesa(s, categorie.get(s.categoriaId))).join('')}
          </ul>
        </section>
      </div>

      <div class="colonna">
        <section class="scheda">
          <h2>Ritmo del mese</h2>
          ${previsione !== null ? `
            <p class="sottotitolo">Di questo passo chiudi il mese a circa
              <strong>${formattaEuroTondo(previsione)}</strong>${budget.totale && previsione > budget.totale
                ? `, <span class="in-aumento">${formattaEuroTondo(previsione - budget.totale)} oltre il budget</span>` : ''}.</p>` : ''}
          ${graficoLinee({
            descrizione: `Spesa accumulata giorno per giorno: ${nomeMese(adesso)} contro il mese prima`,
            serie: [
              { nome: 'Questo mese', valori: cumulata(speseDelMese, dal.slice(0, 7), Number(al.slice(8)), adesso.getDate()), classe: 'serie-attuale' },
              { nome: 'Mese scorso', valori: cumulata(spese, meseScorso.dal.slice(0, 7), Number(meseScorso.al.slice(8))), classe: 'serie-precedente' },
            ],
            limite: budget.totale ? { nome: 'Budget', valore: budget.totale } : null,
          })}
        </section>

        ${righeCategorie.length ? `
          <section class="scheda">
            <div class="testata"><h2>Dove sono andati</h2><a href="#/riepiloghi">Riepiloghi</a></div>
            <ul class="barre-categorie">
              ${righeCategorie.slice(0, 6).map(([id, importo]) => `
                <li><a href="#/storico?categoria=${encodeURIComponent(id)}&${parametriMese}">
                  <div class="riga">
                    <span>${proteggi(categorie.get(id)?.icona || '❔')} ${proteggi(categorie.get(id)?.nome || 'Categoria eliminata')}</span>
                    <strong>${formattaEuro(importo)}</strong>
                  </div>
                  <div class="barra"><div style="width:${(importo / righeCategorie[0][1]) * 100}%;background:${proteggi(categorie.get(id)?.colore || '#888888')}"></div></div>
                </a></li>`).join('')}
            </ul>
          </section>` : ''}

        ${budgetPerCategoria(budget, perCategoria, categorie, parametriMese)}
      </div>
    </div>
  `;

  // "Salta": passa alla scadenza successiva senza registrare la spesa
  contenitore.onclick = async (evento) => {
    const id = evento.target.closest('[data-salta]')?.dataset.salta;
    if (!id) return;
    const { giorniMancanti, ...ricorrenza } = scadenze.find((s) => String(s.id) === id);
    await segnaComePagata(ricorrenza);
    await disegna(contenitore);
    mostraAvviso(`"${ricorrenza.nome}" saltata`, {
      azione: 'Annulla',
      alTocco: async () => { await salva('ricorrenze', ricorrenza); await disegna(contenitore); },
    });
  };
}


/* ---------- I pezzi della Home ---------- */

/** Il riquadro scuro in alto: speso, budget e bilancio del mese. */
function quadroDelMese({ adesso, conti, budget, totaleMeseScorso }) {
  // 1.267,82 € → "1.267" grande e ",82 €" piccolo
  const [intero, decimali] = formattaEuro(conti.spese).split(',');
  const mese = adesso.toLocaleDateString('it-IT', { month: 'long' });

  let confronto = '';
  if (totaleMeseScorso) {
    const differenza = conti.spese - totaleMeseScorso;
    confronto = differenza === 0
      ? 'Come il mese scorso alla stessa data'
      : `<strong>${formattaEuroTondo(Math.abs(differenza))} in ${differenza > 0 ? 'più' : 'meno'}</strong> del mese scorso alla stessa data`;
  }

  return `
    <section class="quadro">
      <p class="etichetta">Speso ${/^[aeiou]/.test(mese) ? 'ad' : 'a'} ${mese}</p>
      <p class="cifra">${intero}<small>,${decimali}</small></p>
      ${confronto ? `<p class="confronto-mese">${confronto}</p>` : ''}

      ${budget.totale ? misuraBudget(conti.spese, budget.totale, adesso) : ''}

      ${conti.entrate || conti.investito ? `
        <dl class="conti">
          <div><dt>Entrate</dt><dd>${formattaEuroTondo(conti.entrate)}</dd></div>
          <div><dt>Investito</dt><dd>${formattaEuroTondo(conti.investito)}</dd></div>
          <div><dt>${conti.rimasto < 0 ? 'In rosso di' : 'Rimasto'}</dt><dd>${formattaEuroTondo(Math.abs(conti.rimasto))}</dd></div>
        </dl>` : `
        <p class="invito"><a href="#/nuova?tipo=entrata">Aggiungi lo stipendio</a> per vedere quanto ti rimane.</p>`}
      ${budget.totale ? '' : `
        <p class="invito"><a href="#/budget">Imposta un budget</a> per sapere quanto puoi ancora spendere.</p>`}
    </section>`;
}

function misuraBudget(speso, limite, adesso) {
  const stato = statoBudget(speso, limite);
  const giorni = giorniRimasti(oggi());
  const giorniDelMese = new Date(adesso.getFullYear(), adesso.getMonth() + 1, 0).getDate();
  const alGiorno = Math.floor(stato.restano / giorni);
  return `
    <div class="misura ${stato.livello}">
      <div class="solco" role="img" aria-label="Usato il ${stato.percentuale}% del budget di ${formattaEuroTondo(limite)}">
        <div class="pieno" style="width:${Math.min(100, stato.percentuale)}%"></div>
        <span class="oggi" style="left:${(adesso.getDate() / giorniDelMese) * 100}%"></span>
      </div>
      <p class="didascalia">
        ${stato.restano >= 0 ? `
          <span>Restano <strong>${formattaEuroTondo(stato.restano)}</strong> su ${formattaEuroTondo(limite)}</span>
          <span><strong>${formattaEuroTondo(alGiorno)}</strong> al giorno</span>` : `
          <span><strong>${formattaEuroTondo(-stato.restano)}</strong> oltre il budget di ${formattaEuroTondo(limite)}</span>`}
      </p>
    </div>`;
}

function rigaScadenza(r, categoria) {
  return `
    <li class="${r.giorniMancanti < 0 ? 'in-ritardo' : ''}">
      ${bollo(categoria, '🔁')}
      <span class="testi">
        <span class="titolo">${proteggi(r.nome)}</span>
        <span class="dettaglio">${r.importo ? `${formattaEuro(r.importo)} · ` : ''}${descriviGiorni(r.giorniMancanti)}${r.giorniMancanti > 1 ? `, ${formattaDataBreve(r.prossimaScadenza)}` : ''}${r.tipo === 'automatica' ? ' · automatica' : ''}</span>
      </span>
      ${r.tipo === 'promemoria' ? `
        <span class="azioni-scadenza">
          <button type="button" class="pulsante-testo" data-salta="${r.id}" aria-label="Salta ${proteggi(r.nome)}">Salta</button>
          <a href="#/nuova?ricorrenza=${r.id}" class="pulsante piccolo">Registra</a>
        </span>` : ''}
    </li>`;
}

function budgetPerCategoria(budget, perCategoria, categorie, parametriMese) {
  const voci = Object.entries(budget.categorie)
    .filter(([id]) => categorie.has(id))
    .map(([id, limite]) => ({ id, limite, speso: perCategoria[id] || 0, ...statoBudget(perCategoria[id] || 0, limite) }))
    .sort((a, b) => b.percentuale - a.percentuale);
  if (!voci.length) return '';
  return `
    <section class="scheda">
      <div class="testata"><h2>Budget per categoria</h2><a href="#/budget">Modifica</a></div>
      <ul class="barre-categorie">
        ${voci.map((v) => `
          <li><a href="#/storico?categoria=${encodeURIComponent(v.id)}&${parametriMese}">
            <div class="riga">
              <span>${proteggi(categorie.get(v.id).icona)} ${proteggi(categorie.get(v.id).nome)}</span>
              ${v.livello === 'oltre'
                ? `<strong class="in-aumento">oltre di ${formattaEuroTondo(-v.restano)}</strong>`
                : `<span>restano <strong>${formattaEuroTondo(v.restano)}</strong></span>`}
            </div>
            <div class="barra ${v.livello}"><div style="width:${Math.min(100, v.percentuale)}%"></div></div>
          </a></li>`).join('')}
      </ul>
    </section>`;
}

/** Prima apertura: tre modi per cominciare. */
function primoAvvio() {
  const passo = (link, simbolo, nome, spiegazione) => `
    <li><a href="${link}">${icona(simbolo)}
      <span class="testi"><strong>${nome}</strong><small>${spiegazione}</small></span>${icona('avanti')}</a></li>`;
  return `
    <section class="quadro">
      <p class="etichetta">Benvenuto</p>
      <p class="cifra">Quanto spendi davvero?</p>
      <p class="invito">Registra ogni spesa in pochi secondi. I dati restano su questo dispositivo.</p>
    </section>
    <section class="scheda">
      <h2>Da dove cominciare</h2>
      <ul class="primi-passi">
        ${passo('#/nuova', 'spesa', 'Inserisci la prima spesa', 'Bastano importo e categoria')}
        ${passo('#/ricorrenza', 'ricorrenze', 'Aggiungi mutuo, stipendio e bollette', 'L\'app li registra o te li ricorda')}
        ${passo('#/budget', 'budget', 'Fissa un budget mensile', 'Per sapere quanto puoi ancora spendere')}
        ${passo('#/backup', 'ripristina', 'Hai già un backup?', 'Ripristina i dati di un altro dispositivo')}
      </ul>
    </section>`;
}
