/* ==========================================================
   SCHERMATA: CONTROLLA CON LA BANCA   (Altro → Controlla con la banca)
   ----------------------------------------------------------
   Scegli l'estratto conto scaricato dalla banca e l'app dice
   quanti movimenti coincidono e quali mancano. Quelli mancanti
   si aggiungono con il modulo già compilato.

   L'estratto resta solo in memoria: sparisce chiudendo l'app.
   Il confronto si rifà ogni volta che torni qui, quindi quello
   che hai appena aggiunto passa da solo tra i "coincidono".

   Gli acquisti periodici di fondi (piano di accumulo) si possono
   registrare e rendere ricorrenti tutti insieme.
   ========================================================== */

import { leggiTutti, salvaInsieme } from '../db.js';
import { caricaCategorie } from '../servizi/categorie.js';
import {
  leggiEstratto, confronta, descrizioneBreve, investimentiPeriodici,
} from '../servizi/estratto-conto.js';
import { creaSpeseAutomatiche } from '../servizi/ricorrenze.js';
import { analizzaTesto } from '../servizi/analisi-testo.js';
import {
  apriFinestra, apriModulo, bollo, importoConSegno, informa, rigaSpesa,
} from '../componenti.js';
import { tipoDi } from '../dati-iniziali.js';
import { icona } from '../icone.js';
import {
  formattaData, formattaDataBreve, formattaEuro, formattaEuroTondo, mostraAvviso, proteggi,
} from '../utils.js';

export const titolo = 'Controlla con la banca';
export const sezione = 'altro';
export const indietro = '#/altro';

let estratto = null; // { nome, movimenti, nonLette }


export async function disegna(contenitore) {
  const [app, categorie, ricorrenze] = await Promise.all([
    leggiTutti('spese'), caricaCategorie(), leggiTutti('ricorrenze')]);
  const confronto = estratto && confronta(estratto.movimenti, app);
  const investimenti = categorie.filter((x) => tipoDi(x) === 'investimento');
  const giaRicorrenti = ricorrenze.filter((r) => r.attiva && investimenti.some((x) => x.id === r.categoriaId));
  const piani = confronto && investimenti.length ? investimentiPeriodici(confronto, giaRicorrenti) : [];
  contenitore.innerHTML = `
    ${estratto ? risultato(confronto, app, categorie, piani) : spiegazione()}
    <input type="file" id="file-estratto" hidden
           accept=".csv,.txt,.xls,.xlsx,.pdf,text/csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
  `;

  contenitore.querySelector('#rendi-ricorrenti')?.addEventListener('click', async () => {
    const categoria = investimenti.find((x) => x.id === 'investimenti') || investimenti[0];
    if (await rendiRicorrenti(piani, categoria, giaRicorrenti.length)) await disegna(contenitore);
  });

  const campo = contenitore.querySelector('#file-estratto');
  contenitore.querySelector('#scegli-estratto').addEventListener('click', () => campo.click());
  campo.addEventListener('change', async () => {
    const file = campo.files[0];
    campo.value = '';
    if (!file) return;
    const finestra = apriFinestra(`
      <p class="finestra-titolo">Lettura dell'estratto conto</p>
      <p id="stato-lettura">Avvio…</p>
      <progress id="barra-lettura" max="100"></progress>`, { chiudibile: false });
    try {
      const letto = await leggiEstratto(file, (testo, percentuale) => {
        finestra.querySelector('#stato-lettura').textContent = testo;
        finestra.querySelector('#barra-lettura').value = percentuale;
      });
      estratto = { nome: file.name, ...letto };
      await disegna(contenitore);
      window.scrollTo(0, 0);
    } catch (errore) {
      console.error(errore);
      informa('Estratto non letto', errore.message);
    } finally {
      finestra.close();
    }
  });
}

/** Fa scegliere gli investimenti e crea una ricorrenza mensile per ognuno. */
async function rendiRicorrenti(piani, categoria, quanteGia) {
  const scelta = await apriModulo({
    titolo: 'Investimenti ricorrenti',
    conferma: 'Crea',
    corpo: `
      <p>Quelli scelti si ripetono ogni mese da soli. L'app registra subito anche quelli che mancano, dalla data della banca a oggi.</p>
      ${quanteGia ? `<p class="nota-info">${icona('attenzione')} <span>Hai già ${quanteGia === 1 ? 'una ricorrenza' : `${quanteGia} ricorrenze`} di investimento.
        Se comprende questi acquisti in un totale unico, qui li conteresti due volte.</span></p>` : ''}
      ${piani.map((p, i) => `
        <label class="campo-check"><input type="checkbox" name="piano-${i}" ${p.variabile ? '' : 'checked'}>
          <span><strong>${proteggi(p.nome)}</strong><br>${formattaEuro(p.importo)} · il ${p.giorno} del mese${p.variabile ? '<br>Importo non tondo: forse cambia ogni volta' : ''}</span></label>`).join('')}`,
  });
  const scelti = scelta ? piani.filter((_, i) => scelta[`piano-${i}`]) : [];
  if (!scelti.length) return false;

  const prima = new Set((await leggiTutti('ricorrenze')).map((r) => r.id));
  const sottocategoria = categoria.sottocategorie.find((s) => s.id === 'pac' && !s.nascosta);
  await salvaInsieme(scelti.map((p) => ['ricorrenze', {
    nome: p.nome,
    tipo: 'automatica',
    importo: p.importo,
    categoriaId: categoria.id,
    sottocategoriaId: sottocategoria?.id || null,
    frequenza: 1,
    prossimaScadenza: p.prossima,
    giorno: p.giorno,
    preavviso: 0,
    fornitore: '',
    metodo: 'Addebito in conto',
    fine: '',
    attiva: true,
  }]));
  const registrati = await creaSpeseAutomatiche();
  mostraAvviso(`${scelti.length === 1 ? '1 ricorrenza creata' : `${scelti.length} ricorrenze create`}, ${registrati === 1 ? '1 movimento registrato' : `${registrati} movimenti registrati`}`, {
    azione: 'Annulla',
    alTocco: async () => {
      const nuove = (await leggiTutti('ricorrenze')).filter((r) => !prima.has(r.id)).map((r) => r.id);
      const movimenti = (await leggiTutti('spese')).filter((m) => nuove.includes(m.ricorrenzaId));
      await salvaInsieme([], [...nuove.map((id) => ['ricorrenze', id]), ...movimenti.map((m) => ['spese', m.id])]);
      window.dispatchEvent(new Event('dati-cambiati'));
    },
  });
  return true;
}

function spiegazione() {
  return `
    <section class="scheda">
      <h2>Hai registrato tutto?</h2>
      <p>Scarica l'estratto conto o la lista movimenti dal sito della tua banca e scegli il file qui.
        L'app lo confronta con i tuoi movimenti e ti mostra quelli che mancano.</p>
      <button type="button" class="pulsante pulsante-principale" id="scegli-estratto">
        ${icona('documento')} Scegli l'estratto conto</button>
      <p class="aiuto">Vanno bene CSV, Excel (.xlsx) e PDF. Se puoi scegliere, meglio CSV o Excel: si leggono senza errori.</p>
      <p class="aiuto">Il file resta su questo dispositivo e non viene salvato.</p>
    </section>`;
}

function risultato(c, app, categorie, piani) {
  const mappa = new Map(categorie.map((x) => [x.id, x]));
  const coincidono = c.trovati.length + c.sommati.length;
  const daControllare = coincidono + c.mancanti.length + c.simili.length;
  const percentuale = daControllare ? Math.round((coincidono / daControllare) * 100) : 0;
  const totaleUscite = c.mancanti.filter((b) => b.importo < 0).reduce((t, b) => t - b.importo, 0);

  const rigaBanca = (b, azione, nota = '') => `
    <li>
      <span class="testi">
        <span class="titolo">${proteggi(descrizioneBreve(b.descrizione) || 'Senza descrizione')}</span>
        <span class="dettaglio">${formattaDataBreve(b.data)}${nota}</span>
      </span>
      <span class="importo ${b.importo > 0 ? 'importo-entrata' : ''}">${b.importo > 0 ? '+' : ''}${formattaEuro(Math.abs(b.importo))}</span>
      ${azione}
    </li>`;

  const aggiungi = (b) => {
    // Categoria e negozio: come l'ultima volta, o dall'elenco dei negozi noti
    const tipo = b.importo > 0 ? 'entrata' : b.motivo === 'Investimento' ? 'investimento' : 'spesa';
    const { fornitore, categoriaId, sottocategoriaId } = analizzaTesto(b.descrizione, { categorie, spesePassate: app });
    const adatta = mappa.has(categoriaId) && tipoDi(mappa.get(categoriaId)) === tipo;
    const parametri = new URLSearchParams({
      da: 'estratto', tipo, data: b.data, importo: Math.abs(b.importo),
      descrizione: fornitore || descrizioneBreve(b.descrizione),
      ...(fornitore ? { fornitore } : {}),
      ...(adatta ? { categoria: categoriaId, sottocategoria: sottocategoriaId || '' } : {}),
    });
    return `<a class="pulsante piccolo" href="#/nuova?${proteggi(parametri.toString())}"
      aria-label="Aggiungi ${proteggi(descrizioneBreve(b.descrizione))}">Aggiungi</a>`;
  };

  return `
    <section class="scheda">
      <h2>${coincidono} su ${daControllare} coincidono</h2>
      <div class="barra" role="img" aria-label="Coincide il ${percentuale}%"><div style="width:${percentuale}%"></div></div>
      <p class="sottotitolo">${c.mancanti.length
        ? `${c.mancanti.length === 1 ? 'Ne manca 1' : `Ne mancano ${c.mancanti.length}`} nell'app${totaleUscite ? `, <strong>${formattaEuroTondo(totaleUscite)}</strong> di uscite` : ''}.`
        : 'Nell\'app non manca niente.'}</p>
      <p class="aiuto">${proteggi(estratto.nome)} · dal ${formattaData(c.dal)} al ${formattaData(c.al)}</p>
      <p></p><button type="button" class="pulsante largo" id="scegli-estratto">${icona('documento')} Scegli un altro file</button>
    </section>

    ${coincidono === 0 ? `
      <p class="nota-info">${icona('attenzione')} <span>Non coincide niente. Controlla che date e importi qui sotto
        siano quelli della banca: forse il file non è stato letto bene. Prova con il CSV o l'Excel.</span></p>` : ''}

    ${estratto.nonLette.length ? sezioneChiusa(`Righe non lette (${estratto.nonLette.length})`,
      'Hanno una data ma non un importo riconoscibile: controllale tu nel documento.',
      `<ul class="elenco-banca">${estratto.nonLette.map((t) => `<li><span class="testi">${proteggi(t.slice(0, 160))}</span></li>`).join('')}</ul>`) : ''}

    ${c.mancanti.length ? `
      <section class="scheda">
        <h2>Mancano nell'app</h2>
        <ul class="elenco-banca">${c.mancanti.map((b) => rigaBanca(b, aggiungi(b))).join('')}</ul>
      </section>` : ''}

    ${c.simili.length ? `
      <section class="scheda">
        <h2>Importo diverso</h2>
        <p class="aiuto">Stessi giorni e cifra quasi uguale: forse è un errore di battitura.</p>
        <ul class="elenco-banca">${c.simili.map(({ banca, app: m }) => rigaBanca(banca, `
          <a class="pulsante piccolo" href="#/nuova?id=${m.id}" aria-label="Correggi ${proteggi(m.descrizione || m.fornitore || '')}">Correggi</a>`,
          ` · nell'app: ${proteggi(m.descrizione || m.fornitore || mappa.get(m.categoriaId)?.nome || '')} ${importoConSegno(m)}`)).join('')}</ul>
      </section>` : ''}

    ${piani.length ? `
      <section class="scheda">
        <h2>Investimenti periodici</h2>
        <p class="aiuto">${piani.length === 1 ? 'Un acquisto' : `${piani.length} acquisti`} di fondi senza una ricorrenza nell'app. Puoi registrarli e ripeterli ogni mese in automatico.</p>
        <p></p><button type="button" class="pulsante largo" id="rendi-ricorrenti">${icona('ricorrenze')} Rendi ricorrenti</button>
      </section>` : ''}

    ${c.nonSpese.length ? sezioneChiusa(`Non sono spese (${c.nonSpese.length})`,
      c.investito.banca ? `Investimenti nel periodo: <strong>${formattaEuro(c.investito.banca)}</strong> in banca, <strong>${formattaEuro(c.investito.app)}</strong> nell'app. Prelievi e spostamenti tra conti tuoi di solito non vanno registrati.`
        : 'Prelievi e spostamenti tra conti tuoi: di solito non vanno registrati.',
      `<ul class="elenco-banca">${c.nonSpese.map((b) => rigaBanca(b, aggiungi(b), ` · ${b.motivo}`)).join('')}</ul>`) : ''}

    ${c.soloApp.length ? sezioneChiusa(`Nell'app ma non in banca (${c.soloApp.length})`,
      'Può essere normale: pagati da un altro conto, in contanti, o non ancora addebitati.',
      `<ul class="elenco-spese">${c.soloApp.map((m) => rigaSpesa(m, mappa.get(m.categoriaId))).join('')}</ul>`) : ''}

    ${c.sommati.length ? sezioneChiusa(`Coincidono sommando più voci (${c.sommati.length})`,
      'Il totale è identico e i giorni sono vicini. Dai un\'occhiata: potrebbe essere un caso.',
      `<ul class="elenco-banca">${c.sommati.map((s) => `
        <li><span class="testi">
          <span class="titolo">${s.app.map((m) => `${proteggi(m.descrizione || m.fornitore || mappa.get(m.categoriaId)?.nome || 'Spesa')} ${importoConSegno(m)}`).join(' + ')}</span>
          <span class="dettaglio">${formattaDataBreve(s.app[0].data)} · in banca: ${s.banca.map((b) => `${proteggi(descrizioneBreve(b.descrizione))} ${formattaEuro(-b.importo)}`).join(' + ')}</span>
        </span></li>`).join('')}</ul>`) : ''}

    ${c.trovati.length ? sezioneChiusa(`Coincidono (${c.trovati.length})`, '',
      `<ul class="elenco-banca">${c.trovati.map(({ banca, app: m }) => `
        <li><a class="riga-spesa" href="#/nuova?id=${m.id}">${bollo(mappa.get(m.categoriaId))}
          <span class="testi"><span class="titolo">${proteggi(m.descrizione || m.fornitore || mappa.get(m.categoriaId)?.nome || 'Spesa')}</span>
            <span class="dettaglio">${formattaDataBreve(m.data)} · in banca: ${proteggi(descrizioneBreve(banca.descrizione))}</span></span>
          <span class="importo">${importoConSegno(m)}</span></a></li>`).join('')}</ul>`) : ''}
  `;
}

function sezioneChiusa(nome, spiega, contenuto) {
  return `
    <details class="scheda">
      <summary>${nome}</summary>
      ${spiega ? `<p class="aiuto">${spiega}</p>` : ''}
      ${contenuto}
    </details>`;
}
