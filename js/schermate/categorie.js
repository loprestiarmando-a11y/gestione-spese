/* ==========================================================
   SCHERMATA: CATEGORIE   (Altro → Categorie)
   ----------------------------------------------------------
   Qui puoi:
   - aggiungere e spostare su/giù le categorie, cambiarne nome,
     icona e colore (il colore si vede nei grafici);
   - aggiungere e rinominare le sottocategorie;
   - NASCONDERE una categoria o sottocategoria: sparisce dal
     modulo ma le spese vecchie la mantengono (lo storico resta);
   - ELIMINARE una categoria o sottocategoria, ma solo se nessuna
     spesa la usa (altrimenti perderesti informazioni).
   ========================================================== */

import { salva, elimina, leggiTutti, contaSpesePerCategoria, spesePerCategoria } from '../db.js';
import { caricaCategorie, creaId } from '../servizi/categorie.js';
import { proteggi, mostraAvviso } from '../utils.js';
import { TIPI_MOVIMENTO, tipoDi } from '../dati-iniziali.js';
import { apriModulo, bollo, chiediConferma, chiediTesto, informa } from '../componenti.js';
import { icona } from '../icone.js';

export const titolo = 'Categorie';
export const sezione = 'altro'; // nella barra resta acceso "Altro"
export const indietro = '#/altro';

// Colori tra cui scegliere (si distinguono bene anche nei grafici)
const COLORI = ['#0f766e', '#0891b2', '#2563eb', '#7c3aed', '#9333ea', '#db2777', '#dc2626',
  '#ea580c', '#ca8a04', '#16a34a', '#65a30d', '#78716c'];

const ICONE = ['🏠', '💡', '🚗', '🛒', '🍽️', '☕', '✈️', '👕', '💊', '🐶', '👶', '🎁', '📚', '🎬',
  '🎮', '⚽', '💇', '🔧', '🪴', '📱', '🚆', '🏖️', '❤️', '🧾', '💼', '💰', '📈', '🏦', '📁', '📦'];

const NOMI_GRUPPI = { spesa: 'Spese', entrata: 'Entrate', investimento: 'Investimenti' };

// Quale categoria è aperta (così resta aperta dopo una modifica)
let aperta = null;


export async function disegna(contenitore) {
  const categorie = await caricaCategorie();

  /* ---------- Disegno della pagina ---------- */

  const pulsanteSotto = (azione, simbolo, nome, c, s) => `
    <button type="button" class="pulsante-icona" title="${nome}" aria-label="${nome} ${proteggi(s.nome)}"
      data-azione="${azione}" data-categoria="${proteggi(c.id)}" data-sotto="${proteggi(s.id)}">${icona(simbolo)}</button>`;

  const riquadro = (c, posizione, quante) => `
    <details class="${c.nascosta ? 'nascosta' : ''}" data-id="${proteggi(c.id)}" ${c.id === aperta ? 'open' : ''}>
      <summary>
        ${bollo(c)}
        <span class="testi">${proteggi(c.nome)}
          ${c.nascosta ? '<small>nascosta</small>' : c.sottocategorie.length ? `<small>${c.sottocategorie.length} sottocategori${c.sottocategorie.length === 1 ? 'a' : 'e'}</small>` : ''}</span>
        ${icona('giu')}
      </summary>
      <div class="corpo">
        <ul class="elenco-sotto">
          ${c.sottocategorie.map((s) => `
            <li class="${s.nascosta ? 'nascosta' : ''}">
              <span class="nome">${proteggi(s.nome)} ${s.nascosta ? '<small>(nascosta)</small>' : ''}</span>
              ${pulsanteSotto('rinomina-sotto', 'matita', 'Rinomina', c, s)}
              ${pulsanteSotto('visibilita-sotto', s.nascosta ? 'occhio' : 'nascosto', s.nascosta ? 'Mostra' : 'Nascondi', c, s)}
              ${pulsanteSotto('elimina-sotto', 'cestino', 'Elimina', c, s)}
            </li>`).join('')}
        </ul>
        <button type="button" class="pulsante-testo" data-azione="aggiungi-sotto" data-categoria="${proteggi(c.id)}">
          ${icona('piu')} Aggiungi sottocategoria
        </button>
        <div class="riga-pulsanti">
          <button type="button" class="pulsante piccolo" data-azione="modifica" data-categoria="${proteggi(c.id)}">${icona('matita')} Modifica</button>
          <button type="button" class="pulsante piccolo" data-azione="visibilita" data-categoria="${proteggi(c.id)}">
            ${c.nascosta ? `${icona('occhio')} Mostra` : `${icona('nascosto')} Nascondi`}</button>
          <button type="button" class="pulsante piccolo" data-azione="su" data-categoria="${proteggi(c.id)}"
                  aria-label="Sposta su" ${posizione === 0 ? 'disabled' : ''}>${icona('su')}</button>
          <button type="button" class="pulsante piccolo" data-azione="giu" data-categoria="${proteggi(c.id)}"
                  aria-label="Sposta giù" ${posizione === quante - 1 ? 'disabled' : ''}>${icona('sotto')}</button>
          <button type="button" class="pulsante piccolo pulsante-pericolo" data-azione="elimina" data-categoria="${proteggi(c.id)}"
                  aria-label="Elimina ${proteggi(c.nome)}">${icona('cestino')}</button>
        </div>
      </div>
    </details>`;

  // Le categorie sono divise in tre gruppi: spese, entrate, investimenti
  contenitore.innerHTML = TIPI_MOVIMENTO.map((tipo) => {
    const gruppo = categorie.filter((c) => tipoDi(c) === tipo.id);
    return `
      <h2 class="titolo-gruppo">${NOMI_GRUPPI[tipo.id]}</h2>
      ${gruppo.length ? `<section class="scheda elenco-categorie">
        ${gruppo.map((c, i) => riquadro(c, i, gruppo.length)).join('')}
      </section>` : ''}
      <button type="button" class="pulsante largo scheda-esterna" data-azione="nuova-categoria" data-tipo="${tipo.id}">
        ${icona('piu')} Nuova categoria di ${tipo.nome.toLowerCase()}
      </button>`;
  }).join('');

  contenitore.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => {
    if (d.open) aperta = d.dataset.id;
    else if (aperta === d.dataset.id) aperta = null;
  }));


  /* ---------- Gestione dei tocchi ----------
     Invece di collegare ogni pulsante uno per uno, ascoltiamo i
     tocchi su tutta la pagina e guardiamo l'attributo data-azione
     del pulsante premuto ("delega degli eventi"). */

  contenitore.onclick = async (evento) => {
    const pulsante = evento.target.closest('[data-azione]');
    if (!pulsante) return;

    const { azione } = pulsante.dataset;
    const categoria = categorie.find((c) => c.id === pulsante.dataset.categoria);
    const sotto = categoria?.sottocategorie.find((s) => s.id === pulsante.dataset.sotto);
    // Lo spostamento su/giù avviene dentro il gruppo dello stesso tipo
    const gruppo = categorie.filter((c) => tipoDi(c) === tipoDi(categoria));

    const AZIONI = {
      'nuova-categoria': () => nuovaCategoria(categorie, pulsante.dataset.tipo),
      modifica: () => modificaCategoria(categoria),
      visibilita: () => cambiaVisibilita(categoria),
      elimina: () => eliminaCategoria(categoria),
      su: () => sposta(gruppo, categoria, -1),
      giu: () => sposta(gruppo, categoria, +1),
      'aggiungi-sotto': () => aggiungiSottocategoria(categoria),
      'rinomina-sotto': () => rinominaSottocategoria(categoria, sotto),
      'visibilita-sotto': () => cambiaVisibilitaSotto(categoria, sotto),
      'elimina-sotto': () => eliminaSottocategoria(categoria, sotto),
    };

    const eseguiAzione = AZIONI[azione];
    if (!eseguiAzione) return;

    // Ogni azione restituisce true se ha cambiato qualcosa:
    // in quel caso ridisegniamo la pagina con i dati aggiornati.
    const cambiato = await eseguiAzione();
    if (cambiato) await disegna(contenitore);
  };
}


/* ==========================================================
   LE AZIONI
   Ognuna restituisce true se ha salvato una modifica.
   ========================================================== */

/**
 * Finestra con nome, icona e colore.
 * Restituisce { nome, icona, colore } oppure null se annulli.
 */
async function chiediCategoria(titoloFinestra, partenza) {
  const icone = ICONE.includes(partenza.icona) ? ICONE : [partenza.icona, ...ICONE];
  const colori = COLORI.includes(partenza.colore) ? COLORI : [partenza.colore, ...COLORI];
  const attesa = apriModulo({
    titolo: titoloFinestra,
    corpo: `
      <label class="campo"><span>Nome</span>
        <input name="nome" required maxlength="40" autocomplete="off" value="${proteggi(partenza.nome)}"></label>
      <div class="campo"><span>Icona</span>
        <div class="scelta-griglia" data-per="icona">
          ${icone.map((i) => `<button type="button" data-valore="${proteggi(i)}" aria-pressed="${i === partenza.icona}">${proteggi(i)}</button>`).join('')}
        </div></div>
      <label class="campo"><span>…o scrivi un'altra emoji</span>
        <input name="icona" required maxlength="12" autocomplete="off" value="${proteggi(partenza.icona)}"></label>
      <div class="campo"><span>Colore nei grafici</span>
        <div class="scelta-griglia colori" data-per="colore">
          ${colori.map((c, i) => `<button type="button" data-valore="${proteggi(c)}" aria-pressed="${c === partenza.colore}"
            aria-label="Colore ${i + 1}" style="background:${proteggi(c)}"></button>`).join('')}
        </div>
        <input type="hidden" name="colore" value="${proteggi(partenza.colore)}"></div>`,
  });

  // Toccare un'icona o un colore riempie il campo corrispondente
  const modulo = document.querySelector('dialog[open]:last-of-type form');
  modulo.addEventListener('click', (evento) => {
    const scelto = evento.target.closest('[data-valore]');
    if (!scelto) return;
    const griglia = scelto.closest('[data-per]');
    griglia.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === scelto)));
    modulo.elements[griglia.dataset.per].value = scelto.dataset.valore;
  });

  const risposta = await attesa;
  if (!risposta?.nome.trim()) return null;
  return { nome: risposta.nome.trim(), icona: risposta.icona.trim() || partenza.icona, colore: risposta.colore };
}

async function nuovaCategoria(categorie, tipo = 'spesa') {
  const scelta = await chiediCategoria('Nuova categoria', {
    nome: '', icona: '📁', colore: COLORI[categorie.length % COLORI.length],
  });
  if (!scelta) return false;

  const nuova = {
    id: creaId(scelta.nome, categorie.map((c) => c.id)),
    ...scelta,
    ordine: Math.max(0, ...categorie.map((c) => c.ordine)) + 1,
    tipo,
    nascosta: false,
    sottocategorie: [],
  };
  await salva('categorie', nuova);
  aperta = nuova.id;
  mostraAvviso(`Categoria "${nuova.nome}" aggiunta`);
  return true;
}

async function modificaCategoria(categoria) {
  const scelta = await chiediCategoria('Modifica categoria', categoria);
  if (!scelta) return false;
  await salva('categorie', { ...categoria, ...scelta });
  return true;
}

async function cambiaVisibilita(categoria) {
  await salva('categorie', { ...categoria, nascosta: !categoria.nascosta });
  return true;
}

async function eliminaCategoria(categoria) {
  const quante = await contaSpesePerCategoria(categoria.id);
  if (quante > 0) {
    await informa(`"${categoria.nome}" è in uso`, `La usano ${quante} moviment${quante === 1 ? 'o' : 'i'}: `
      + 'per non perdere lo storico non si può eliminare. Puoi però nasconderla.');
    return false;
  }
  const ricorrenza = (await leggiTutti('ricorrenze')).find((r) => r.categoriaId === categoria.id);
  if (ricorrenza) {
    await informa(`"${categoria.nome}" è in uso`, `La usa la ricorrenza "${ricorrenza.nome}": cambiale prima categoria.`);
    return false;
  }
  const ok = await chiediConferma({ titolo: `Eliminare "${categoria.nome}"?`, conferma: 'Elimina', pericolo: true });
  if (!ok) return false;
  await elimina('categorie', categoria.id);
  mostraAvviso('Categoria eliminata');
  return true;
}

/** Scambia la posizione di una categoria con quella sopra (-1) o sotto (+1). */
async function sposta(categorie, categoria, direzione) {
  const indice = categorie.indexOf(categoria);
  const vicina = categorie[indice + direzione];
  if (!vicina) return false;

  // Rinumeriamo tutte le posizioni 1, 2, 3... e scambiamo le due
  const nuovoOrdine = [...categorie];
  nuovoOrdine[indice] = vicina;
  nuovoOrdine[indice + direzione] = categoria;
  for (let i = 0; i < nuovoOrdine.length; i += 1) {
    await salva('categorie', { ...nuovoOrdine[i], ordine: i + 1 });
  }
  return true;
}

async function aggiungiSottocategoria(categoria) {
  const nome = await chiediTesto({ titolo: `Nuova sottocategoria di ${categoria.nome}`, etichetta: 'Nome' });
  if (!nome) return false;
  const id = creaId(nome, categoria.sottocategorie.map((s) => s.id));
  const sottocategorie = [...categoria.sottocategorie, { id, nome, nascosta: false }];
  await salva('categorie', { ...categoria, sottocategorie });
  return true;
}

/** Sostituisce una sottocategoria con una sua versione modificata. */
function aggiornaSotto(categoria, sotto, modifiche) {
  const sottocategorie = categoria.sottocategorie.map(
    (s) => (s.id === sotto.id ? { ...s, ...modifiche } : s),
  );
  return salva('categorie', { ...categoria, sottocategorie });
}

async function rinominaSottocategoria(categoria, sotto) {
  const nome = await chiediTesto({ titolo: 'Rinomina sottocategoria', etichetta: 'Nome', valore: sotto.nome });
  if (!nome) return false;
  await aggiornaSotto(categoria, sotto, { nome });
  return true;
}

async function cambiaVisibilitaSotto(categoria, sotto) {
  await aggiornaSotto(categoria, sotto, { nascosta: !sotto.nascosta });
  return true;
}

async function eliminaSottocategoria(categoria, sotto) {
  const spese = await spesePerCategoria(categoria.id);
  const quante = spese.filter((s) => s.sottocategoriaId === sotto.id).length;
  if (quante > 0) {
    await informa(`"${sotto.nome}" è in uso`, `La usano ${quante} moviment${quante === 1 ? 'o' : 'i'}: `
      + 'per non perdere lo storico non si può eliminare. Puoi però nasconderla.');
    return false;
  }
  const ok = await chiediConferma({ titolo: `Eliminare "${sotto.nome}"?`, conferma: 'Elimina', pericolo: true });
  if (!ok) return false;
  const sottocategorie = categoria.sottocategorie.filter((s) => s.id !== sotto.id);
  await salva('categorie', { ...categoria, sottocategorie });
  return true;
}
