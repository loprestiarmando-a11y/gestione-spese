/* ==========================================================
   SCHERMATA: NUOVA SPESA (e MODIFICA / DUPLICA)
   ----------------------------------------------------------
   Lo stesso modulo serve per più cose, a seconda dell'indirizzo:
   - #/nuova                 → inserire una spesa nuova
   - #/nuova?id=5            → modificare (o eliminare) la spesa n° 5
   - #/nuova?copia=5         → nuova spesa partendo da una copia della n° 5
   - #/nuova?ricorrenza=3    → registrare il pagamento di una scadenza
   - #/nuova?tipo=entrata    → nuova entrata (o tipo=investimento)

   TIPO DI MOVIMENTO
   In alto c'è un selettore Spesa / Entrata / Investimento:
   cambia le categorie mostrate e viene salvato con il movimento.

   Pensato per essere VELOCE dal telefono:
   - obbligatori solo importo e categoria (la data è già oggi);
   - le categorie sono pulsanti grandi da toccare;
   - i campi meno usati stanno chiusi in "Altri dettagli".

   ALLEGATO E LETTURA AUTOMATICA
   Puoi allegare una foto o un PDF. Con "Leggi i dati dal
   documento" l'app prova a compilare il modulo da sola:
   i campi compilati vengono evidenziati e NIENTE viene salvato
   finché non controlli e premi "Salva".
   ========================================================== */

import { leggi, leggiTutti, salva, elimina, confrontaSpeseRecentiPrima } from '../db.js';
import { caricaCategorie } from '../servizi/categorie.js';
import {
  preparaAllegato, salvaAllegato, leggiAllegato, eliminaAllegato,
  mostraAllegato, formattaDimensione,
} from '../servizi/allegati.js';
import { segnaComePagata } from '../servizi/ricorrenze.js';
import {
  METODI_PAGAMENTO, METODO_PREDEFINITO, TIPI_MOVIMENTO, tipoDi,
} from '../dati-iniziali.js';
import { apriFinestra } from '../componenti.js';
import {
  oggi, leggiImporto, centesimiInTesto, proteggi, mostraAvviso, formattaData,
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
  let valori = { data: oggi(), metodo: METODO_PREDEFINITO };

  if (spesa) {
    valori = spesa;
  } else if (parametri.copia) {
    // Duplica: copiamo tutto tranne id, data, allegato e date tecniche
    const originale = await leggi('spese', Number(parametri.copia));
    if (originale) {
      const { id, allegatoId, creataIl, modificataIl, ricorrenzaId, ...resto } = originale;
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

  // Apriamo "Altri dettagli" se contiene già qualche valore
  const dettagliPieni = Boolean(
    valori.fornitore || valori.note || valori.periodoDal || valori.periodoAl
    || (valori.metodo && valori.metodo !== METODO_PREDEFINITO),
  );


  /* ---------- 2. Disegna il modulo ---------- */

  contenitore.innerHTML = `
    <form id="modulo-spesa" class="modulo" novalidate>

      ${ricorrenza ? `
        <p class="nota-info">🔁 Scadenza <strong>${proteggi(ricorrenza.nome)}</strong>
          del ${formattaData(ricorrenza.prossimaScadenza)}. Controlla l'importo e salva.</p>` : ''}

      <!-- TIPO: spesa, entrata o investimento -->
      <div class="linguette" role="group" aria-label="Tipo di movimento">
        ${TIPI_MOVIMENTO.map((t) => `
          <button type="button" data-tipo="${t.id}">${t.icona} ${t.nome}</button>`).join('')}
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
      </div>

      <!-- CATEGORIA: pulsanti da toccare -->
      <fieldset class="scheda">
        <legend>Categoria</legend>
        <div class="griglia-categorie"></div>
        <!-- Le sottocategorie compaiono dopo aver scelto la categoria -->
        <div id="sottocategorie" class="chips"></div>
      </fieldset>

      <!-- DATA E DESCRIZIONE -->
      <div class="scheda">
        <label class="campo">
          <span>Data</span>
          <input type="date" id="data" name="data" required value="${proteggi(valori.data)}">
        </label>
        <label class="campo">
          <span>Descrizione</span>
          <input type="text" id="descrizione" name="descrizione"
                 placeholder="es. Spesa settimanale"
                 value="${proteggi(valori.descrizione)}">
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

      <button type="submit" class="pulsante pulsante-principale" id="pulsante-salva"></button>

      ${spesa ? `
        <div class="riga-pulsanti">
          <button type="button" id="annulla" class="pulsante">Annulla</button>
          <a href="#/nuova?copia=${spesa.id}" class="pulsante">⧉ Duplica</a>
          <button type="button" id="elimina" class="pulsante pulsante-pericolo">Elimina</button>
        </div>` : ''}
    </form>
  `;


  /* ---------- 3. Categorie e sottocategorie ---------- */

  const modulo = contenitore.querySelector('#modulo-spesa');
  const campi = modulo.elements;
  const boxSottocategorie = contenitore.querySelector('#sottocategorie');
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
    );
    contenitore.querySelector('.griglia-categorie').innerHTML = visibili.map((c) => `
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
    });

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

  contenitore.querySelector('.griglia-categorie').addEventListener('click', (evento) => {
    const pulsante = evento.target.closest('[data-categoria]');
    if (!pulsante) return;
    if (pulsante.dataset.categoria !== categoriaScelta) {
      categoriaScelta = pulsante.dataset.categoria;
      sottocategoriaScelta = null; // cambiando categoria si azzera la sottocategoria
    }
    aggiornaScelte();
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
   * Se scrivi un fornitore già usato e non hai ancora scelto la
   * categoria, l'app propone quella usata l'ultima volta.
   */
  function proponiCategoriaDaFornitore(fornitore) {
    if (categoriaScelta || !fornitore) return;
    const precedente = tutteLeSpese
      .filter((s) => s.fornitore && s.fornitore.toLowerCase() === fornitore.toLowerCase())
      .sort(confrontaSpeseRecentiPrima)[0];
    const categoria = categorie.find((c) => c.id === precedente?.categoriaId);
    if (precedente && categoria && tipoDi(categoria) === tipoAttivo) {
      categoriaScelta = precedente.categoriaId;
      sottocategoriaScelta = precedente.sottocategoriaId || null;
      aggiornaScelte();
    }
  }
  campi.fornitore.addEventListener('change', () => proponiCategoriaDaFornitore(campi.fornitore.value.trim()));


  /* ---------- 4. Allegato ---------- */

  const boxAllegato = contenitore.querySelector('#box-allegato');

  /** Ridisegna il riquadro dell'allegato in base allo stato attuale. */
  function disegnaAllegato() {
    const mostrato = allegatoNuovo || (rimuoviAttuale ? null : allegatoAttuale);

    if (!mostrato) {
      boxAllegato.innerHTML = `
        <div class="riga-pulsanti">
          <button type="button" class="pulsante" data-azione="foto">📷 Foto scontrino</button>
          <button type="button" class="pulsante" data-azione="documento">📄 PDF o file</button>
        </div>
        <p class="aiuto">Facoltativo. Dopo averlo scelto potrai far leggere i dati all'app.</p>`;
      return;
    }

    const icona = mostrato.tipo.startsWith('image/') ? '🖼️' : '📄';
    boxAllegato.innerHTML = `
      <div class="riga-allegato">
        <span class="icona" aria-hidden="true">${icona}</span>
        <span class="testi">
          <span class="titolo">${proteggi(mostrato.nome)}</span>
          <span class="dettaglio">${formattaDimensione(mostrato.dimensione)}${allegatoNuovo ? ' · da salvare' : ''}</span>
        </span>
        <button type="button" class="pulsante-icona" data-azione="vedi" title="Vedi" aria-label="Vedi allegato">👁</button>
        <button type="button" class="pulsante-icona" data-azione="rimuovi" title="Rimuovi" aria-label="Rimuovi allegato">🗑</button>
      </div>
      <button type="button" class="pulsante pulsante-lettura" data-azione="leggi">
        ✨ Leggi i dati dal documento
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
      finestra.remove();
      mostraAvviso('Lettura non riuscita: compila i campi a mano');
      return;
    }
    finestra.remove();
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
  }

  modulo.addEventListener('submit', async (evento) => {
    evento.preventDefault(); // impedisce al browser di ricaricare la pagina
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
    if (ricorrenza) dati.ricorrenzaId = ricorrenza.id;

    try {
      // Allegato: salviamo il nuovo ed eliminiamo quello sostituito/rimosso
      const vecchioId = spesa?.allegatoId || null;
      if (allegatoNuovo) {
        dati.allegatoId = await salvaAllegato(allegatoNuovo);
      } else if (rimuoviAttuale) {
        dati.allegatoId = null;
      }
      if (vecchioId && dati.allegatoId !== vecchioId) {
        await eliminaAllegato(vecchioId);
      }

      await salva('spese', dati);

      // Se era il pagamento di una scadenza, passiamo alla successiva
      if (ricorrenza) await segnaComePagata(ricorrenza);
    } catch (errore) {
      console.error(errore);
      mostraErrore(`Salvataggio non riuscito: ${errore.message}`);
      return;
    }

    const nome = nomeTipo(tipoAttivo);
    mostraAvviso(spesa ? 'Modifiche salvate ✓' : `${nome.charAt(0).toUpperCase()}${nome.slice(1)} salvat${tipoAttivo === 'investimento' ? 'o' : 'a'} ✓`);
    location.hash = '#/home';
  });


  /* ---------- 7. Annulla ed Elimina (solo in modifica) ---------- */

  if (spesa) {
    contenitore.querySelector('#annulla').addEventListener('click', () => history.back());

    contenitore.querySelector('#elimina').addEventListener('click', async () => {
      if (!confirm('Eliminare definitivamente questo movimento (e il suo allegato)?')) return;
      if (spesa.allegatoId) await eliminaAllegato(spesa.allegatoId);
      await elimina('spese', spesa.id);
      mostraAvviso('Eliminato');
      location.hash = '#/home';
    });
  }
}
