/* ==========================================================
   SCHERMATA: CATEGORIE   (Altro → Categorie)
   ----------------------------------------------------------
   Qui puoi:
   - aggiungere, rinominare, spostare su/giù le categorie;
   - aggiungere e rinominare le sottocategorie;
   - NASCONDERE una categoria o sottocategoria: sparisce dal
     modulo ma le spese vecchie la mantengono (lo storico resta);
   - ELIMINARE una categoria o sottocategoria, ma solo se nessuna
     spesa la usa (altrimenti perderesti informazioni).

   Per chiedere nomi e conferme usiamo le finestrelle standard
   del browser (prompt e confirm): semplici e funzionano ovunque.
   ========================================================== */

import { salva, elimina, contaSpesePerCategoria, spesePerCategoria } from '../db.js';
import { caricaCategorie, creaId } from '../servizi/categorie.js';
import { proteggi, mostraAvviso } from '../utils.js';
import { TIPI_MOVIMENTO, tipoDi } from '../dati-iniziali.js';

export const titolo = 'Categorie';
export const sezione = 'altro'; // nella barra resta acceso "Altro"

// Colori assegnati a turno alle nuove categorie (per i grafici)
const COLORI_NUOVE = ['#0d9488', '#7c3aed', '#c2410c', '#0369a1', '#be123c', '#4d7c0f'];


export async function disegna(contenitore) {
  const categorie = await caricaCategorie();

  /* ---------- Disegno della pagina ---------- */

  contenitore.innerHTML = `
    <p><a href="#/altro" class="link-indietro">‹ Altro</a></p>

    ${TIPI_MOVIMENTO.map((tipo) => {
      // Le categorie sono divise in tre gruppi: spese, entrate, investimenti
      const gruppo = categorie.filter((c) => tipoDi(c) === tipo.id);
      return `
    <h3 class="titolo-gruppo">${tipo.icona} ${tipo.id === 'spesa' ? 'Spese' : tipo.id === 'entrata' ? 'Entrate' : 'Investimenti'}</h3>
    <button type="button" class="pulsante" style="width:100%;margin-bottom:12px"
            data-azione="nuova-categoria" data-tipo="${tipo.id}">
      ＋ Nuova categoria (${tipo.nome.toLowerCase()})
    </button>

    ${gruppo.map((c, posizione) => `
      <section class="scheda ${c.nascosta ? 'nascosta' : ''}">
        <div class="riga-categoria">
          <span class="icona-grande" aria-hidden="true">${proteggi(c.icona)}</span>
          <strong class="nome">
            ${proteggi(c.nome)}
            ${c.nascosta ? '<small>(nascosta)</small>' : ''}
          </strong>
          <span class="azioni">
            <button type="button" class="pulsante-icona" title="Sposta su" aria-label="Sposta su"
              data-azione="su" data-categoria="${c.id}" ${posizione === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="pulsante-icona" title="Sposta giù" aria-label="Sposta giù"
              data-azione="giu" data-categoria="${c.id}"
              ${posizione === gruppo.length - 1 ? 'disabled' : ''}>↓</button>
          </span>
        </div>

        <div class="riga-pulsanti piccoli">
          <button type="button" class="pulsante" data-azione="modifica" data-categoria="${c.id}">✏️ Modifica</button>
          <button type="button" class="pulsante" data-azione="visibilita" data-categoria="${c.id}">
            ${c.nascosta ? '👁 Mostra' : '🙈 Nascondi'}
          </button>
          <button type="button" class="pulsante pulsante-pericolo" data-azione="elimina" data-categoria="${c.id}">🗑 Elimina</button>
        </div>

        <ul class="elenco-sotto">
          ${c.sottocategorie.map((s) => `
            <li class="${s.nascosta ? 'nascosta' : ''}">
              <span class="nome">${proteggi(s.nome)} ${s.nascosta ? '<small>(nascosta)</small>' : ''}</span>
              <button type="button" class="pulsante-icona" title="Rinomina" aria-label="Rinomina ${proteggi(s.nome)}"
                data-azione="rinomina-sotto" data-categoria="${c.id}" data-sotto="${s.id}">✏️</button>
              <button type="button" class="pulsante-icona" title="${s.nascosta ? 'Mostra' : 'Nascondi'}"
                aria-label="${s.nascosta ? 'Mostra' : 'Nascondi'} ${proteggi(s.nome)}"
                data-azione="visibilita-sotto" data-categoria="${c.id}" data-sotto="${s.id}">${s.nascosta ? '👁' : '🙈'}</button>
              <button type="button" class="pulsante-icona" title="Elimina" aria-label="Elimina ${proteggi(s.nome)}"
                data-azione="elimina-sotto" data-categoria="${c.id}" data-sotto="${s.id}">🗑</button>
            </li>`).join('')}
        </ul>
        <button type="button" class="pulsante-testo" data-azione="aggiungi-sotto" data-categoria="${c.id}">
          ＋ Aggiungi sottocategoria
        </button>
      </section>
    `).join('')}`;
    }).join('')}
  `;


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

/** Chiede un testo; restituisce null se l'utente annulla o lascia vuoto. */
function chiediTesto(domanda, valoreIniziale = '') {
  const risposta = prompt(domanda, valoreIniziale);
  if (risposta === null) return null;
  const pulito = risposta.trim();
  return pulito || null;
}

async function nuovaCategoria(categorie, tipo = 'spesa') {
  const nome = chiediTesto('Nome della nuova categoria:');
  if (!nome) return false;
  const icona = chiediTesto('Icona (un\'emoji, es. 🐶). Lascia vuoto per 📁', '') || '📁';

  const nuova = {
    id: creaId(nome, categorie.map((c) => c.id)),
    nome,
    icona,
    colore: COLORI_NUOVE[categorie.length % COLORI_NUOVE.length],
    ordine: Math.max(0, ...categorie.map((c) => c.ordine)) + 1,
    tipo,
    nascosta: false,
    sottocategorie: [],
  };
  await salva('categorie', nuova);
  mostraAvviso(`Categoria "${nome}" aggiunta`);
  return true;
}

async function modificaCategoria(categoria) {
  const nome = chiediTesto('Nuovo nome:', categoria.nome);
  if (!nome) return false;
  const icona = chiediTesto('Icona (emoji):', categoria.icona) || categoria.icona;
  await salva('categorie', { ...categoria, nome, icona });
  return true;
}

async function cambiaVisibilita(categoria) {
  await salva('categorie', { ...categoria, nascosta: !categoria.nascosta });
  return true;
}

async function eliminaCategoria(categoria) {
  const quante = await contaSpesePerCategoria(categoria.id);
  if (quante > 0) {
    alert(`"${categoria.nome}" è usata da ${quante} spes${quante === 1 ? 'a' : 'e'}.\n\n`
      + 'Per non perdere lo storico non si può eliminare: puoi però nasconderla.');
    return false;
  }
  if (!confirm(`Eliminare la categoria "${categoria.nome}"?`)) return false;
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
  const nome = chiediTesto(`Nuova sottocategoria di "${categoria.nome}":`);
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
  const nome = chiediTesto('Nuovo nome:', sotto.nome);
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
    alert(`"${sotto.nome}" è usata da ${quante} spes${quante === 1 ? 'a' : 'e'}.\n\n`
      + 'Per non perdere lo storico non si può eliminare: puoi però nasconderla.');
    return false;
  }
  if (!confirm(`Eliminare la sottocategoria "${sotto.nome}"?`)) return false;
  const sottocategorie = categoria.sottocategorie.filter((s) => s.id !== sotto.id);
  await salva('categorie', { ...categoria, sottocategorie });
  return true;
}
