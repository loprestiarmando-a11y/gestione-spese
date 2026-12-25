/* ==========================================================
   UTILS.JS - piccole funzioni usate in tutta l'app
   ----------------------------------------------------------
   Importi, date, testi e messaggi a comparsa.

   NOTA SUGLI IMPORTI: li salviamo in CENTESIMI (numeri interi).
   12,50 € → 1250. Così evitiamo gli errori di arrotondamento
   dei computer con i decimali (0,1 + 0,2 = 0,30000000000000004).
   ========================================================== */


/* ---------- Importi ---------- */

const formatoEuro = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
  useGrouping: 'always', // 1.250,00 € (di suo l'italiano scriverebbe 1250,00 €)
});

/** 1250 → "12,50 €" */
export function formattaEuro(centesimi) {
  return formatoEuro.format((centesimi || 0) / 100);
}

/** 125049 → "1.250 €": senza centesimi, per le cifre indicative */
export function formattaEuroTondo(centesimi) {
  const euro = Math.round((centesimi || 0) / 100);
  return `${euro.toLocaleString('it-IT', { useGrouping: 'always' })}\u00a0€`;
}

/** 1250 → "12,50" (senza simbolo, per riempire i campi del modulo) */
export function centesimiInTesto(centesimi) {
  return (centesimi / 100).toFixed(2).replace('.', ',');
}

/**
 * Legge l'importo scritto dall'utente e lo trasforma in centesimi.
 * Accetta: "12,50"  "12.50"  "1.234,56"  "€ 8"  "8,5"  "1.250"
 * Restituisce null se il testo non è un importo valido.
 */
export function leggiImporto(testo) {
  let pulito = String(testo).replace(/[€\s]/g, '');
  if (!pulito) return null;

  if (pulito.includes(',')) {
    // Formato italiano: i punti sono separatori delle migliaia
    pulito = pulito.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(pulito)) {
    // "1.250" → milleduecentocinquanta: tre cifre dopo il punto = migliaia
    pulito = pulito.replace(/\./g, '');
  }

  // Deve essere: cifre, eventualmente punto e 1-2 decimali
  if (!/^\d+(\.\d{1,2})?$/.test(pulito)) return null;

  return Math.round(parseFloat(pulito) * 100);
}


/* ---------- Date ----------
   Le date sono salvate come testo "AAAA-MM-GG" (es. "2026-12-02"):
   si ordinano correttamente e non hanno problemi di fuso orario. */

/** Trasforma un oggetto Date nel testo "AAAA-MM-GG" (ora locale). */
export function dataInTesto(data) {
  const a = data.getFullYear();
  const m = String(data.getMonth() + 1).padStart(2, '0');
  const g = String(data.getDate()).padStart(2, '0');
  return `${a}-${m}-${g}`;
}

/** La data di oggi come "AAAA-MM-GG". */
export function oggi() {
  return dataInTesto(new Date());
}

/** Primo e ultimo giorno del mese che contiene la data indicata. */
export function limitiDelMese(data = new Date()) {
  const primo = new Date(data.getFullYear(), data.getMonth(), 1);
  const ultimo = new Date(data.getFullYear(), data.getMonth() + 1, 0);
  return { dal: dataInTesto(primo), al: dataInTesto(ultimo) };
}

/**
 * Date di inizio e fine dei periodi usati nei filtri.
 * Restituisce { dal, al } oppure null per "tutto".
 */
export function intervalloPeriodo(chiave, adesso = new Date()) {
  const a = adesso.getFullYear();
  const m = adesso.getMonth();
  const da = (anno, mese, giorno) => dataInTesto(new Date(anno, mese, giorno));
  switch (chiave) {
    case 'questo-mese': return { dal: da(a, m, 1), al: da(a, m + 1, 0) };
    case 'mese-scorso': return { dal: da(a, m - 1, 1), al: da(a, m, 0) };
    case 'ultimi-3-mesi': return { dal: da(a, m - 2, 1), al: da(a, m + 1, 0) };
    case 'ultimi-12-mesi': return { dal: da(a, m - 11, 1), al: da(a, m + 1, 0) };
    case 'quest-anno': return { dal: `${a}-01-01`, al: `${a}-12-31` };
    case 'anno-scorso': return { dal: `${a - 1}-01-01`, al: `${a - 1}-12-31` };
    default: return null;
  }
}

/**
 * Aggiunge mesi a una data "AAAA-MM-GG", mantenendo il giorno
 * richiesto quando possibile (31 gen + 1 mese → 28/29 feb).
 * "giornoPreferito" evita che il giorno "scivoli" nel tempo:
 * dopo febbraio si torna al 31 (o all'ultimo giorno del mese).
 */
export function aggiungiMesi(testo, mesi, giornoPreferito) {
  const [a, m, g] = testo.split('-').map(Number);
  const giorno = giornoPreferito || g;
  const ultimoGiorno = new Date(a, m - 1 + mesi + 1, 0).getDate();
  return dataInTesto(new Date(a, m - 1 + mesi, Math.min(giorno, ultimoGiorno)));
}

/** Differenza in giorni tra due date "AAAA-MM-GG" (b - a). */
export function giorniTra(a, b) {
  return Math.round((testoInData(b) - testoInData(a)) / 86_400_000);
}

/** "2026-12-02" → oggetto Date (a mezzanotte, ora locale). */
export function testoInData(testo) {
  const [a, m, g] = testo.split('-').map(Number);
  return new Date(a, m - 1, g);
}

/** "2026-12-02" → "2 dic 2026" */
export function formattaData(testo) {
  if (!testo) return '';
  return testoInData(testo).toLocaleDateString('it-IT', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

/** "Oggi", "Ieri" oppure "lun 21 dicembre" */
export function nomeGiorno(testo, dataDiOggi = oggi()) {
  const distanza = giorniTra(testo, dataDiOggi);
  if (distanza === 0) return 'Oggi';
  if (distanza === 1) return 'Ieri';
  return testoInData(testo).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'long' });
}

/** Come formattaData, ma senza l'anno se è quello in corso: "2 dic" */
export function formattaDataBreve(testo) {
  if (testo.slice(0, 4) !== oggi().slice(0, 4)) return formattaData(testo);
  return testoInData(testo).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

/** Nome del mese con l'anno: "dicembre 2026" */
export function nomeMese(data = new Date()) {
  return data.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
}


/* ---------- Testi ---------- */

/**
 * Rende "innocuo" un testo prima di inserirlo nell'HTML.
 * Senza questa protezione, una descrizione come "<b>ciao" verrebbe
 * interpretata come codice e potrebbe rompere la pagina.
 * Va usata su OGNI testo scritto dall'utente.
 */
export function proteggi(testo) {
  return String(testo ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


/* ---------- Messaggio a comparsa ("toast") ---------- */

/**
 * Mostra per qualche secondo un messaggio in basso.
 * Esempio: mostraAvviso('Spesa salvata')
 *
 * Può avere un pulsante, per esempio per tornare sui propri passi:
 *   mostraAvviso('Eliminata', { azione: 'Annulla', alTocco: ripristina })
 * In quel caso resta visibile più a lungo.
 */
export function mostraAvviso(testo, { azione, alTocco } = {}) {
  document.querySelector('.avviso')?.remove(); // uno alla volta
  const avviso = document.createElement('div');
  avviso.className = 'avviso';
  avviso.setAttribute('role', 'status');
  avviso.textContent = testo;

  if (azione) {
    const pulsante = document.createElement('button');
    pulsante.type = 'button';
    pulsante.textContent = azione;
    pulsante.addEventListener('click', () => { avviso.remove(); alTocco(); });
    avviso.appendChild(pulsante);
  }
  document.body.appendChild(avviso);

  const durata = azione ? 7000 : 3000;
  setTimeout(() => avviso.classList.add('in-uscita'), durata);
  setTimeout(() => avviso.remove(), durata + 400);
}


/* ---------- Passare da una schermata all'altra ---------- */

/**
 * Va a un'altra schermata TOGLIENDO quella attuale dalla cronologia:
 * dopo un salvataggio, "indietro" non deve riaprire il modulo già usato.
 */
export function sostituisciSchermata(indirizzo) {
  history.replaceState(history.state, '', indirizzo);
  window.dispatchEvent(new CustomEvent('dati-cambiati', { detail: { altezza: 0 } }));
}

/**
 * Torna alla schermata da cui si è arrivati (es. lo Storico con i
 * suoi filtri). Se l'app è stata aperta direttamente qui, va a "ripiego".
 */
export function tornaIndietro(ripiego = '#/home') {
  if (history.state?.passo > 0) history.back();
  else location.hash = ripiego;
}
