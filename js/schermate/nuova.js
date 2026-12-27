/* ==========================================================
   SCHERMATA: NUOVA SPESA (e MODIFICA / DUPLICA)
   ----------------------------------------------------------
   Lo stesso modulo serve per più cose, a seconda dell'indirizzo:
   - #/nuova                 → inserire una spesa nuova
   - #/nuova?id=5            → modificare (o eliminare) la spesa n° 5
   - #/nuova?copia=5         → nuova spesa partendo da una copia della n° 5
   - #/nuova?ricorrenza=3    → registrare il pagamento di una scadenza
   - #/nuova?tipo=entrata    → nuova entrata (o tipo=investimento)
   - #/nuova?da=estratto&importo=…&data=…  → movimento trovato nell'estratto
     conto, già compilato; dopo il salvataggio si torna al confronto

   TIPO DI MOVIMENTO
   In alto c'è un selettore Spesa / Entrata / Investimento:
   cambia le categorie mostrate e viene salvato con il movimento.

   Pensato per essere VELOCE dal telefono:
   - obbligatori solo importo e categoria (la data è già oggi);
   - le categorie sono pulsanti grandi da toccare;
   - le categorie che usi di più sono le prime;
   - i campi meno usati stanno chiusi in "Altri dettagli";
   - quello che scrivi resta come "bozza" se esci senza salvare.

   ALLEGATO E LETTURA AUTOMATICA
   Puoi allegare una foto o un PDF. Con "Leggi i dati dal
   documento" l'app prova a compilare il modulo da sola:
   i campi compilati vengono evidenziati e NIENTE viene salvato
   finché non controlli e premi "Salva".
   ========================================================== */

import { leggi, leggiTutti, salvaInsieme, salvaMovimento, confrontaSpeseRecentiPrima } from '../db.js';
import { caricaCategorie } from '../servizi/categorie.js';
import {
  preparaAllegato, datiAllegato, leggiAllegato, mostraAllegato, formattaDimensione,
} from '../servizi/allegati.js';
import { dopoIlPagamento, primaDelPagamento } from '../servizi/ricorrenze.js';
import { categoriePiuUsate } from '../servizi/budget.js';
import { leggiBozza, salvaBozza, cancellaBozza } from '../servizi/bozza.js';
import {
  METODI_PAGAMENTO, METODO_PREDEFINITO, TIPI_MOVIMENTO, tipoDi,
} from '../dati-iniziali.js';
import { apriFinestra } from '../componenti.js';
import { icona } from '../icone.js';
import {
  oggi, dataInTesto, leggiImporto, centesimiInTesto, proteggi, mostraAvviso, formattaData, formattaEuro, tornaIndietro,
  sostituisciSchermata,
} from '../utils.js';

// Il titolo cambia in base a cosa stiamo facendo
export function titolo(parametri) {
  if (parametri.id) return 'Modifica';
  if (parametri.copia) return 'Duplica';
  if (parametri.ricorrenza) return 'Registra';
  return titoloNuovo(parametri.tipo);
}

/** "Nuova spesa", "Nuova entrata", "Nuovo investimento" */
function titoloNuovo(tipo) {
  if (tipo === 'entrata') return 'Nuova entrata';
  if (tipo === 'investimento') return 'Nuovo investimento';
  return 'Nuova spesa';
}

/** "spesa", "entrata", "investimento" con l'articolo giusto per i messaggi */
function nomeTipo(tipo) {
  return TIPI_MOVIMENTO.find((t) => t.id === tipo)?.nome.toLowerCase() || 'spesa';
}

// Nella barra in basso resta acceso il pulsante "+"
export const sezione = 'nuova';

// Freccia "indietro" in modifica, copia e pagamento di una scadenza
export function indietro(parametri) {
  return parametri.id || parametri.copia || parametri.ricorrenza ? '#/home'
    : parametri.da === 'estratto' ? '#/estratto' : null;
}


export async function disegna(contenitore, parametri) {
  /* ---------- 1. Carica i dati che servono ---------- */

  const categorie = await caricaCategorie();
  const tutteLeSpese = await leggiTutti('spese');

  // In modifica: la spesa da modificare
  let spesa = null;
  if (parametri.id) {
    spesa = await leggi('spese', Number(parametri.id));
    if (!spesa) {
      contenitore.innerHTML = '<div class="scheda"><p class="vuoto">Questa spesa non esiste più.</p></div>';
      return;
    }
  }

  // Valori di partenza del modulo
  let valori = { data: parametri.data || oggi(), metodo: METODO_PREDEFINITO };

  if (parametri.da === 'estratto') {
    valori = {
      ...valori,
      importo: Number(parametri.importo) || null,
      descrizione: parametri.descrizione,
      fornitore: parametri.fornitore,
      categoriaId: categorie.some((c) => c.id === parametri.categoria) ? parametri.categoria : null,
      sottocategoriaId: parametri.sottocategoria || null,
    };
  }

  let giaRicorrente = false;
  if (spesa) {
    valori = spesa;
    giaRicorrente = Boolean(spesa.ricorrenzaId && await leggi('ricorrenze', spesa.ricorrenzaId));
  } else if (parametri.copia) {
    // Duplica: copiamo tutto tranne id, data, allegato e date tecniche
    const originale = await leggi('spese', Number(parametri.copia));
    if (originale) {
      const { id, allegatoId, creataIl, modificataIl, ricorrenzaId, scadenzaRegistrata, ...resto } = originale;
      valori = { ...resto, data: oggi() };
    }
  }

  // Pagamento di una scadenza ricorrente: precompiliamo dai suoi dati
  let ricorrenza = null;
  if (parametri.ricorrenza) {
    ricorrenza = await leggi('ricorrenze', Number(parametri.ricorrenza));
    if (ricorrenza) {
      valori = {
        ...valori,
        importo: ricorrenza.importo || null,
        categoriaId: ricorrenza.categoriaId,
        sottocategoriaId: ricorrenza.sottocategoriaId,
        descrizione: ricorrenza.nome,
        fornitore: ricorrenza.fornitore,
        metodo: ricorrenza.metodo || METODO_PREDEFINITO,
        // Data: quella della scadenza se è già passata, altrimenti oggi
        data: ricorrenza.prossimaScadenza <= oggi() ? ricorrenza.prossimaScadenza : oggi(),
      };
    }
  }

  // Tipo di movimento: da quello che stiamo modificando/copiando,
  // dalla categoria della ricorrenza, dall'indirizzo, o "spesa"
  const categoriaIniziale = categorie.find((c) => c.id === valori.categoriaId);
  let tipoAttivo = valori.tipo
    || (categoriaIniziale ? tipoDi(categoriaIniziale) : null)
    || (TIPI_MOVIMENTO.some((t) => t.id === parametri.tipo) ? parametri.tipo : 'spesa');

  // Per le entrate nuove il metodo tipico è il bonifico (es. lo stipendio)
  if (!spesa && tipoAttivo === 'entrata' && valori.metodo === METODO_PREDEFINITO) {
    valori = { ...valori, metodo: 'Bonifico' };
  }

  // Stato attuale delle scelte fatte con i pulsanti
  let categoriaScelta = valori.categoriaId || null;
  let sottocategoriaScelta = valori.sottocategoriaId || null;

  // Stato dell'allegato:
  // - allegatoAttuale: quello già salvato con la spesa (in modifica)
  // - allegatoNuovo:   quello appena scelto, non ancora salvato
  let allegatoAttuale = spesa?.allegatoId ? await leggiAllegato(spesa.allegatoId) : null;
  let allegatoNuovo = null;
  let rimuoviAttuale = false;

  // Fornitori già usati in passato: li proponiamo mentre scrivi
  const fornitoriUsati = [...new Set(
    tutteLeSpese.map((s) => s.fornitore).filter(Boolean),
  )].sort();

  // Descrizioni già usate, dalla più recente
  const descrizioniUsate = [...new Set(
    [...tutteLeSpese].sort(confrontaSpeseRecentiPrima).map((s) => s.descrizione).filter(Boolean),
  )].slice(0, 100);

  // Apriamo "Altri dettagli" se contiene già qualche valore
  const dettagliPieni = Boolean(
    valori.fornitore || valori.note || valori.periodoDal || valori.periodoAl
    || (valori.metodo && valori.metodo !== METODO_PREDEFINITO),
  );


  /* ---------- 2. Disegna il modulo ---------- */

  contenitore.innerHTML = `
    <form id="modulo-spesa" class="modulo" novalidate>
      <div id="box-bozza"></div>

      ${ricorrenza ? `
        <p class="nota-info">${icona('ricorrenze')} <span>Scadenza <strong>${proteggi(ricorrenza.nome)}</strong>
          del ${formattaData(ricorrenza.prossimaScadenza)}. Controlla l'importo e salva.</span></p>` : ''}

      <!-- TIPO: spesa, entrata o investimento -->
      <div class="linguette" role="group" aria-label="Tipo di movimento">
        ${TIPI_MOVIMENTO.map((t) => `
          <button type="button" data-tipo="${t.id}">${t.nome}</button>`).join('')}
      </div>

      <!-- IMPORTO: grande, in alto, la prima cosa da scrivere -->
      <div class="scheda campo-importo">
        <label for="importo">Importo</label>
        <div class="importo-riga">
          <span aria-hidden="true">€</span>
          <input id="importo" name="importo" inputmode="decimal" autocomplete="off"
                 placeholder="0,00" required
                 value="${valori.importo ? centesimiInTesto(valori.importo) : ''}">
        </div>
        <div class="riga-data" id="date-veloci">
          <button type="button" class="chip" data-giorno="0">Oggi</button>
          <button type="button" class="chip" data-giorno="-1">Ieri</button>
          <input type="date" id="data" name="data" aria-label="Data" required value="${proteggi(valori.data)}">
        </div>
      </div>

      <!-- CATEGORIA: pulsanti da toccare -->
      <fieldset class="scheda">
        <legend>Categoria</legend>
        <div class="griglia-categorie"></div>
      </fieldset>

      <!-- DESCRIZIONE -->
      <div class="scheda">
        <label class="campo">
          <span>Descrizione</span>
          <input type="text" id="descrizione" name="descrizione" list="elenco-descrizioni" autocomplete="off"
                 placeholder="es. Spesa settimanale"
                 value="${proteggi(valori.descrizione)}">
          <datalist id="elenco-descrizioni">
            ${descrizioniUsate.map((d) => `<option value="${proteggi(d)}">`).join('')}
          </datalist>
        </label>
      </div>

      <!-- ALLEGATO: foto dello scontrino o PDF della bolletta -->
      <div class="scheda">
        <h2>Scontrino o documento</h2>
        <div id="box-allegato"></div>
        <!-- I due campi "file" sono nascosti: li aprono i pulsanti -->
        <input type="file" id="file-foto" accept="image/*" hidden>
        <input type="file" id="file-documento" accept="application/pdf,image/*" hidden>
      </div>

      <!-- CAMPI FACOLTATIVI: chiusi di solito, si aprono con un tocco -->
      <details class="scheda" id="altri-dettagli" ${dettagliPieni ? 'open' : ''}>
        <summary>Altri dettagli</summary>

        <label class="campo">
          <span>Fornitore / negozio</span>
          <input type="text" id="fornitore" name="fornitore" list="elenco-fornitori"
                 placeholder="es. Enel, Esselunga…" value="${proteggi(valori.fornitore)}">
          <datalist id="elenco-fornitori">
            ${fornitoriUsati.map((f) => `<option value="${proteggi(f)}">`).join('')}
          </datalist>
        </label>

        <label class="campo">
          <span>Metodo di pagamento</span>
          <select id="metodo" name="metodo">
            <option value="">—</option>
            ${METODI_PAGAMENTO.map((m) => `
              <option ${m === valori.metodo ? 'selected' : ''}>${proteggi(m)}</option>`).join('')}
          </select>
        </label>

        <div class="campo">
          <span>Periodo di riferimento (es. per le bollette)</span>
          <div class="due-colonne">
            <label>dal <input type="date" id="periodoDal" name="periodoDal"
                              value="${proteggi(valori.periodoDal)}"></label>
            <label>al <input type="date" id="periodoAl" name="periodoAl"
                             value="${proteggi(valori.periodoAl)}"></label>
          </div>
        </div>

        <label class="campo">
          <span>Note</span>
          <textarea id="note" name="note" rows="3">${proteggi(valori.note)}</textarea>
        </label>
      </details>

      <p id="errore-modulo" class="errore" role="alert" hidden></p>

      ${spesa ? `
        ${giaRicorrente ? '' : `<a href="#/ricorrenza?movimento=${spesa.id}" class="pulsante largo scheda-esterna">${icona('ricorrenze')} Rendi ricorrente</a>`}
        <div class="riga-pulsanti esterni">
          <a href="#/nuova?copia=${spesa.id}" class="pulsante">${icona('copia')} Duplica</a>
          <button type="button" id="elimina" class="pulsante pulsante-pericolo">${icona('cestino')} Elimina</button>
        </div>` : ''}

      <div class="barra-salva">
        ${spesa || ricorrenza || parametri.da ? '' : '<button type="button" class="pulsante" id="salva-ancora">Salva e<br>aggiungi altro</button>'}
        <button type="submit" class="pulsante pulsante-principale" id="pulsante-salva"></button>
      </div>
    </form>
  `;


  /* ---------- 3. Categorie e sottocategorie ---------- */

  const modulo = contenitore.querySelector('#modulo-spesa');
  const campi = modulo.elements;
  const griglia = contenitore.querySelector('.griglia-categorie');
  // Le sottocategorie si aprono dentro la griglia, sotto la categoria scelta
  const boxSottocategorie = document.createElement('div');
  boxSottocategorie.id = 'sottocategorie';
  boxSottocategorie.className = 'chips';
  boxSottocategorie.setAttribute('role', 'group');
  boxSottocategorie.setAttribute('aria-label', 'Sottocategoria');

  // Le tre categorie più usate davanti, le altre nel loro ordine
  const piuUsate = categoriePiuUsate(tutteLeSpese, oggi());
  const posto = (c) => (piuUsate.includes(c.id) ? piuUsate.indexOf(c.id) : piuUsate.length);
  const boxErrore = contenitore.querySelector('#errore-modulo');

  /**
   * Disegna i pulsanti delle categorie del tipo attivo
   * (non nascoste, più quella già scelta) e aggiorna titolo e pulsante.
   */
  function disegnaCategorie() {
    contenitore.querySelectorAll('[data-tipo]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.tipo === tipoAttivo));
    });
    const visibili = categorie.filter(
      (c) => tipoDi(c) === tipoAttivo && (!c.nascosta || c.id === categoriaScelta),
    ).sort((a, b) => posto(a) - posto(b));
    griglia.innerHTML = visibili.map((c) => `
      <button type="button" class="pulsante-categoria" data-categoria="${proteggi(c.id)}"
              aria-pressed="false" aria-label="${proteggi(c.nome)}">
        <span class="icona" aria-hidden="true">${proteggi(c.icona)}</span>
        <span>${proteggi(c.nome)}</span>
      </button>`).join('') || '<p class="vuoto">Nessuna categoria: aggiungila in Altro → Categorie.</p>';

    contenitore.querySelector('#pulsante-salva').textContent = spesa
      ? 'Salva modifiche'
      : `Salva ${nomeTipo(tipoAttivo)}`;
    if (!spesa && !parametri.copia && !ricorrenza) {
      const testo = titoloNuovo(tipoAttivo);
      document.getElementById('titolo-schermata').textContent = testo;
      document.title = `${testo} · Gestione Spese`;
    }
    aggiornaScelte();
  }

  // Cambio di tipo: si azzera la categoria (le categorie sono diverse)
  contenitore.querySelector('.linguette').addEventListener('click', (evento) => {
    const nuovo = evento.target.closest('[data-tipo]')?.dataset.tipo;
    if (!nuovo || nuovo === tipoAttivo) return;
    tipoAttivo = nuovo;
    categoriaScelta = null;
    sottocategoriaScelta = null;
    // Metodo proposto: bonifico per le entrate, carta per il resto
    const metodo = contenitore.querySelector('#metodo');
    if (nuovo === 'entrata' && metodo.value === METODO_PREDEFINITO) metodo.value = 'Bonifico';
    if (nuovo !== 'entrata' && metodo.value === 'Bonifico') metodo.value = METODO_PREDEFINITO;
    disegnaCategorie();
  });

  /** Aggiorna l'aspetto dei pulsanti categoria e mostra le sottocategorie. */
  function aggiornaScelte() {
    contenitore.querySelectorAll('.pulsante-categoria').forEach((pulsante) => {
      const scelto = pulsante.dataset.categoria === categoriaScelta;
      pulsante.setAttribute('aria-pressed', String(scelto));
      if (scelto) pulsante.after(boxSottocategorie);
    });
    if (!categoriaScelta) boxSottocategorie.remove();

    const categoria = categorie.find((c) => c.id === categoriaScelta);
    const sottocategorie = categoria
      ? categoria.sottocategorie.filter((s) => !s.nascosta || s.id === sottocategoriaScelta)
      : [];

    boxSottocategorie.innerHTML = sottocategorie.map((s) => `
      <button type="button" class="chip" data-sottocategoria="${proteggi(s.id)}"
              aria-pressed="${s.id === sottocategoriaScelta}">
        ${proteggi(s.nome)}
      </button>`).join('');
  }

  griglia.addEventListener('click', (evento) => {
    const pulsante = evento.target.closest('[data-categoria]');
    if (!pulsante) return;
    if (pulsante.dataset.categoria !== categoriaScelta) {
      categoriaScelta = pulsante.dataset.categoria;
      sottocategoriaScelta = null; // cambiando categoria si azzera la sottocategoria
    }
    aggiornaScelte();
    boxSottocategorie.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // se finisce sotto la barra
  });

  // Tocco su una sottocategoria (un secondo tocco la deseleziona)
  boxSottocategorie.addEventListener('click', (evento) => {
    const chip = evento.target.closest('[data-sottocategoria]');
    if (!chip) return;
    const id = chip.dataset.sottocategoria;
    sottocategoriaScelta = sottocategoriaScelta === id ? null : id;
    aggiornaScelte();
  });

  disegnaCategorie();

  /**
   * Se scrivi una descrizione o un fornitore già usati e non hai
   * ancora scelto la categoria, l'app propone quella dell'ultima volta.
   * @param {'descrizione'|'fornitore'} campo
   */
  function proponiCategoria(campo) {
    const testo = campi[campo].value.trim().toLowerCase();
    if (categoriaScelta || !testo) return;
    const precedente = tutteLeSpese
      .filter((s) => tipoDi(s) === tipoAttivo && s[campo]?.toLowerCase() === testo)
      .sort(confrontaSpeseRecentiPrima)[0];
    const categoria = categorie.find((c) => c.id === precedente?.categoriaId);
    if (precedente && categoria && tipoDi(categoria) === tipoAttivo) {
      categoriaScelta = precedente.categoriaId;
      sottocategoriaScelta = precedente.sottocategoriaId || null;
      aggiornaScelte();
    }
  }
  campi.fornitore.addEventListener('change', () => proponiCategoria('fornitore'));
  campi.descrizione.addEventListener('change', () => proponiCategoria('descrizione'));

  // Importo già compilato: al primo tocco si seleziona tutto, così basta riscriverlo
  const importoIniziale = campi.importo.value;
  campi.importo.addEventListener('focus', () => {
    if (importoIniziale && campi.importo.value === importoIniziale) setTimeout(() => campi.importo.select());
  });

  // "Oggi", "Ieri"
  const dataVeloce = (giorni) => {
    const d = new Date();
    return dataInTesto(new Date(d.getFullYear(), d.getMonth(), d.getDate() + giorni));
  };
  function aggiornaDateVeloci() {
    contenitore.querySelectorAll('[data-giorno]').forEach((b) => {
      b.setAttribute('aria-pressed', String(dataVeloce(Number(b.dataset.giorno)) === campi.data.value));
    });
  }
  contenitore.querySelector('#date-veloci').addEventListener('click', (evento) => {
    const giorno = evento.target.closest('[data-giorno]')?.dataset.giorno;
    if (giorno === undefined) return;
    campi.data.value = dataVeloce(Number(giorno));
    aggiornaDateVeloci();
  });
  campi.data.addEventListener('change', aggiornaDateVeloci);
  aggiornaDateVeloci();


  /* ---------- 4. Allegato ---------- */

  const boxAllegato = contenitore.querySelector('#box-allegato');

  /** Ridisegna il riquadro dell'allegato in base allo stato attuale. */
  function disegnaAllegato() {
    const mostrato = allegatoNuovo || (rimuoviAttuale ? null : allegatoAttuale);

    if (!mostrato) {
      boxAllegato.innerHTML = `
        <div class="riga-pulsanti">
          <button type="button" class="pulsante" data-azione="foto">${icona('foto')} Foto</button>
          <button type="button" class="pulsante" data-azione="documento">${icona('documento')} PDF o file</button>
        </div>
        <p class="aiuto">Facoltativo. Dopo averlo scelto potrai far leggere i dati all'app.</p>`;
      return;
    }

    boxAllegato.innerHTML = `
      <div class="riga-allegato">
        ${icona(mostrato.tipo.startsWith('image/') ? 'immagine' : 'documento')}
        <span class="testi">
          <span class="titolo">${proteggi(mostrato.nome)}</span>
          <span class="dettaglio">${formattaDimensione(mostrato.dimensione)}${allegatoNuovo ? ' · da salvare' : ''}</span>
        </span>
        <button type="button" class="pulsante-icona" data-azione="vedi" title="Vedi" aria-label="Vedi allegato">${icona('occhio')}</button>
        <button type="button" class="pulsante-icona" data-azione="rimuovi" title="Rimuovi" aria-label="Rimuovi allegato">${icona('cestino')}</button>
      </div>
      <button type="button" class="pulsante pulsante-lettura" data-azione="leggi">
        ${icona('scintille')} Leggi i dati dal documento
      </button>`;
  }

  boxAllegato.addEventListener('click', async (evento) => {
    const azione = evento.target.closest('[data-azione]')?.dataset.azione;
    if (azione === 'foto') campi['file-foto'].click();
    if (azione === 'documento') campi['file-documento'].click();
    if (azione === 'vedi') mostraAllegato(allegatoNuovo || allegatoAttuale);
    if (azione === 'rimuovi') {
      if (allegatoNuovo) allegatoNuovo = null;
      else rimuoviAttuale = true;
      disegnaAllegato();
    }
    if (azione === 'leggi') await leggiDocumento();
  });

  /** Quando scegli un file, lo prepariamo (comprimendo le foto). */
  async function fileScelto(evento) {
    const file = evento.target.files[0];
    evento.target.value = ''; // permette di riscegliere lo stesso file
    if (!file) return;
    boxAllegato.innerHTML = '<p class="vuoto">Preparazione del file…</p>';
    try {
      allegatoNuovo = await preparaAllegato(file);
    } catch (errore) {
      console.error(errore);
      mostraAvviso('Impossibile leggere questo file');
    }
    disegnaAllegato();
    aggiornaBozza();
  }
  campi['file-foto'].addEventListener('change', fileScelto);
  campi['file-documento'].addEventListener('change', fileScelto);

  disegnaAllegato();


  /* ---------- 5. Lettura automatica (PDF e OCR) ---------- */

  /**
   * Fa leggere il documento all'app e compila i campi trovati.
   * Il codice della lettura (pesante) viene caricato solo ora,
   * la prima volta che serve: così l'app resta veloce.
   */
  async function leggiDocumento() {
    const allegato = allegatoNuovo || allegatoAttuale;
    if (!allegato) return;

    const finestra = apriFinestra(`
      <p class="finestra-titolo">Lettura del documento</p>
      <p id="stato-lettura">Avvio…</p>
      <progress id="barra-lettura" max="100" value="0"></progress>
      <p class="aiuto">La prima volta può servire qualche secondo in più.
        Tutto avviene sul dispositivo: il documento non viene inviato a nessuno.</p>`,
    { chiudibile: false });
    const stato = finestra.querySelector('#stato-lettura');
    const barra = finestra.querySelector('#barra-lettura');

    let risultato;
    try {
      const { leggiDatiDaFile } = await import('../servizi/lettura.js');
      risultato = await leggiDatiDaFile(allegato.originale || allegato.blob, {
        categorie,
        spesePassate: tutteLeSpese,
        avanzamento: (testo, percentuale) => {
          stato.textContent = testo;
          if (percentuale != null) barra.value = percentuale;
        },
      });
    } catch (errore) {
      console.error(errore);
      finestra.close();
      mostraAvviso('Lettura non riuscita: compila i campi a mano');
      return;
    }
    finestra.close();
    applicaRisultato(risultato);
  }

  /** Scrive nel modulo i valori letti ed evidenzia i campi toccati. */
  function applicaRisultato(r) {
    const compilati = [];
    const imposta = (campo, valore) => {
      if (!valore) return;
      campo.value = valore;
      campo.classList.add('compilato-auto');
      compilati.push(campo);
    };

    imposta(campi.importo, r.importo ? centesimiInTesto(r.importo) : '');
    imposta(campi.data, r.data);
    aggiornaDateVeloci();
    imposta(campi.fornitore, r.fornitore);
    imposta(campi.periodoDal, r.periodoDal);
    imposta(campi.periodoAl, r.periodoAl);
    if (!campi.descrizione.value) imposta(campi.descrizione, r.descrizione);

    if (r.categoriaId) {
      // Es. una busta paga fa passare il modulo su "Entrata"
      const categoria = categorie.find((c) => c.id === r.categoriaId);
      if (categoria) tipoAttivo = tipoDi(categoria);
      categoriaScelta = r.categoriaId;
      sottocategoriaScelta = r.sottocategoriaId || null;
      disegnaCategorie();
    }

    // Se abbiamo compilato campi dentro "Altri dettagli", lo apriamo
    if (r.fornitore || r.periodoDal) contenitore.querySelector('#altri-dettagli').open = true;

    // Togliamo l'evidenziazione quando l'utente modifica il campo
    compilati.forEach((c) => c.addEventListener('input', () => c.classList.remove('compilato-auto'), { once: true }));

    const trovati = [
      r.importo && 'importo', r.data && 'data', r.fornitore && 'fornitore',
      r.periodoDal && 'periodo', r.categoriaId && 'categoria',
    ].filter(Boolean);

    aggiornaBozza();
    if (trovati.length) {
      boxErrore.hidden = true;
      mostraAvviso(`Trovati: ${trovati.join(', ')}. Controlla e salva.`);
    } else {
      mostraAvviso('Non sono riuscito a leggere i dati: compila a mano');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }


  /* ---------- 6. Salvataggio ---------- */

  function mostraErrore(testo) {
    boxErrore.textContent = testo;
    boxErrore.hidden = false;
    boxErrore.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  let salvataggioInCorso = false; // un doppio tocco non deve salvare due volte

  modulo.addEventListener('submit', (evento) => {
    evento.preventDefault(); // impedisce al browser di ricaricare la pagina
    salvaModulo();
  });
  contenitore.querySelector('#salva-ancora')?.addEventListener('click', () => salvaModulo({ aggiungiAltro: true }));

  async function salvaModulo({ aggiungiAltro = false } = {}) {
    if (salvataggioInCorso) return;
    boxErrore.hidden = true;

    const importo = leggiImporto(campi.importo.value);

    // Controlli prima di salvare
    if (importo === null || importo <= 0) {
      mostraErrore('Scrivi un importo valido, per esempio 12,50');
      campi.importo.focus();
      return;
    }
    if (!categoriaScelta) {
      mostraErrore('Scegli una categoria');
      return;
    }
    if (!campi.data.value) {
      mostraErrore('Indica la data');
      return;
    }
    if (campi.periodoDal.value && campi.periodoAl.value
        && campi.periodoDal.value > campi.periodoAl.value) {
      mostraErrore('Nel periodo di riferimento, "dal" deve venire prima di "al"');
      return;
    }

    salvataggioInCorso = true;
    const adesso = new Date().toISOString();
    const dati = {
      ...(spesa || { creataIl: adesso }), // in modifica teniamo id e data di creazione
      importo,
      tipo: tipoAttivo,
      categoriaId: categoriaScelta,
      sottocategoriaId: sottocategoriaScelta,
      data: campi.data.value,
      descrizione: campi.descrizione.value.trim(),
      fornitore: campi.fornitore.value.trim(),
      metodo: campi.metodo.value,
      periodoDal: campi.periodoDal.value,
      periodoAl: campi.periodoAl.value,
      note: campi.note.value.trim(),
      modificataIl: adesso,
    };
    if (ricorrenza) {
      dati.ricorrenzaId = ricorrenza.id;
      dati.scadenzaRegistrata = ricorrenza.prossimaScadenza; // serve se poi lo elimini
    }
    // L'allegato attuale va tolto se ne hai scelto un altro o l'hai rimosso
    const daTogliere = allegatoNuovo || rimuoviAttuale ? spesa?.allegatoId : null;
    if (daTogliere) dati.allegatoId = null;

    try {
      await salvaMovimento(dati, {
        allegatoNuovo: allegatoNuovo && datiAllegato(allegatoNuovo),
        allegatoDaTogliere: daTogliere,
        // Se era il pagamento di una scadenza, passiamo alla successiva
        ricorrenza: ricorrenza && dopoIlPagamento(ricorrenza),
      });
    } catch (errore) {
      console.error(errore);
      salvataggioInCorso = false;
      mostraErrore(`Salvataggio non riuscito: ${errore.message}`);
      return;
    }

    cancellaBozza();
    if (spesa) {
      mostraAvviso('Modifiche salvate');
      tornaIndietro();
      return;
    }
    const nome = nomeTipo(tipoAttivo);
    mostraAvviso(`${nome.charAt(0).toUpperCase()}${nome.slice(1)} di ${formattaEuro(importo)} salvat${tipoAttivo === 'investimento' ? 'o' : 'a'}`);
    if (aggiungiAltro) {
      // Modulo pulito, stesso tipo e stessa data: comodo per più scontrini di fila
      await disegna(contenitore, { tipo: tipoAttivo, data: dati.data });
      window.scrollTo(0, 0);
      contenitore.querySelector('#importo').focus();
      return;
    }
    if (parametri.da === 'estratto') tornaIndietro('#/estratto');
    else sostituisciSchermata('#/home');
  }


  /* ---------- 7. Bozza: niente si perde se esci senza salvare ---------- */

  const NOMI_CAMPI = ['importo', 'data', 'descrizione', 'fornitore', 'metodo', 'periodoDal', 'periodoAl', 'note'];
  const chiaveBozza = location.hash;
  const statoModulo = () => ({
    campi: Object.fromEntries(NOMI_CAMPI.map((n) => [n, campi[n].value])),
    tipoAttivo,
    categoriaScelta,
    sottocategoriaScelta,
    allegato: Boolean(allegatoNuovo),
  });
  const statoIniziale = JSON.stringify(statoModulo());

  function aggiornaBozza() {
    if (salvataggioInCorso || !modulo.isConnected) return;
    const attuale = statoModulo();
    if (JSON.stringify(attuale) === statoIniziale) cancellaBozza(chiaveBozza);
    else salvaBozza(chiaveBozza, attuale);
  }
  for (const tipo of ['input', 'change', 'click']) modulo.addEventListener(tipo, aggiornaBozza);

  const bozza = leggiBozza(chiaveBozza);
  if (bozza) {
    for (const n of NOMI_CAMPI) campi[n].value = bozza.campi[n];
    tipoAttivo = bozza.tipoAttivo;
    categoriaScelta = categorie.some((c) => c.id === bozza.categoriaScelta) ? bozza.categoriaScelta : null;
    sottocategoriaScelta = bozza.sottocategoriaScelta;
    disegnaCategorie();
    aggiornaDateVeloci();
    contenitore.querySelector('#box-bozza').innerHTML = `
      <p class="nota-info"><span class="testi">Hai ritrovato quello che non avevi salvato.${
        bozza.allegato ? ' Scegli di nuovo la foto o il PDF.' : ''}</span>
        <button type="button" class="pulsante-testo" id="scarta-bozza">Scarta</button></p>`;
    contenitore.querySelector('#scarta-bozza').addEventListener('click', (evento) => {
      evento.stopPropagation(); // il tocco non deve salvare di nuovo la bozza
      cancellaBozza();
      disegna(contenitore, parametri);
    });
  }


  /* ---------- 8. Elimina (solo in modifica) ---------- */

  // Niente "sei sicuro?": si elimina subito, ma per qualche secondo
  // si può annullare e torna tutto com'era, allegato compreso
  contenitore.querySelector('#elimina')?.addEventListener('click', async () => {
    const allegato = spesa.allegatoId ? await leggiAllegato(spesa.allegatoId) : null;
    // Se era il pagamento di una scadenza, la scadenza torna da pagare
    const pagata = spesa.ricorrenzaId ? await leggi('ricorrenze', spesa.ricorrenzaId) : null;
    const riaperta = primaDelPagamento(pagata, spesa.scadenzaRegistrata);
    salvataggioInCorso = true; // da qui in poi niente bozze
    await salvaInsieme(
      riaperta ? [['ricorrenze', riaperta]] : [],
      [['spese', spesa.id], ...(allegato ? [['allegati', allegato.id]] : [])],
    );
    cancellaBozza();
    mostraAvviso(riaperta ? 'Eliminato: la scadenza torna da pagare' : 'Movimento eliminato', {
      azione: 'Annulla',
      alTocco: async () => {
        await salvaInsieme([
          ['spese', spesa],
          ...(allegato ? [['allegati', allegato]] : []),
          ...(riaperta ? [['ricorrenze', pagata]] : []),
        ]);
        window.dispatchEvent(new Event('dati-cambiati'));
      },
    });
    tornaIndietro();
  });

  // Sul computer il cursore è già nell'importo (sul telefono coprirebbe
  // subito mezzo schermo con la tastiera)
  if (!spesa && window.matchMedia('(pointer: fine)').matches) setTimeout(() => campi.importo.focus());
}
