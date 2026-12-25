/* ==========================================================
   SERVIZIO GRAFICI - disegna grafici semplici in SVG
   ----------------------------------------------------------
   SVG è un formato di disegno che il browser capisce
   direttamente: non serve nessuna libreria esterna.
   Tre tipi di grafico:
   - graficoBarre:     barre affiancate (es. 2026 contro 2025)
   - graficoLinee:     andamento giorno per giorno
   - graficoCiambella: torta con il buco (es. spese per categoria)

   Toccando (o passando sopra con il mouse) una colonna, i valori
   esatti compaiono nella riga sotto il grafico. Con la tastiera:
   ci si sposta sul grafico e si usano le frecce destra e sinistra.
   ========================================================== */

import { proteggi, formattaEuro, formattaEuroTondo } from '../utils.js';

// Misure "interne" del disegno: il browser lo adatta allo schermo.
// Una larghezza piccola (380) rende le scritte leggibili sul telefono.
const LARGHEZZA = 380;
const ALTEZZA = 200;
const SINISTRA = 38;
const DESTRA = 8;
const ALTO = 10;
const BASSO = 24;
const AREA_L = LARGHEZZA - SINISTRA - DESTRA;
const AREA_A = ALTEZZA - BASSO - ALTO;

/** Arrotonda il massimo dell'asse a un numero "tondo" (es. 873 → 1000). */
function massimoTondo(valore) {
  if (valore <= 0) return 10000; // nessun dato: asse fino a 100 €
  const potenza = 10 ** Math.floor(Math.log10(valore));
  const passi = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10];
  return passi.map((p) => p * potenza).find((v) => v >= valore);
}

/** Linee orizzontali di riferimento con i loro valori. */
function griglia(massimo) {
  return [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const y = ALTO + AREA_A * (1 - f);
    return `<line x1="${SINISTRA}" x2="${LARGHEZZA - DESTRA}" y1="${y}" y2="${y}" class="linea-griglia"/>
      <text x="${SINISTRA - 6}" y="${y + 4}" text-anchor="end" class="testo-asse">${formattaEuroTondo(massimo * f).replace(/\s?€/, '')}</text>`;
  }).join('');
}

/** Zona invisibile da toccare, larga quanto tutta la colonna. */
function zona(x, larghezza, testo) {
  return `<rect class="zona" x="${x}" y="${ALTO}" width="${larghezza}" height="${AREA_A + BASSO}"
    data-lettura="${proteggi(testo)}"/>`;
}

function legenda(serie) {
  return serie.length > 1 ? `
    <div class="legenda">
      ${serie.map((s) => `<span><i class="${s.classe}"></i>${proteggi(s.nome)}</span>`).join('')}
    </div>` : '';
}

function figura(descrizione, disegno, serie, numeri = '') {
  return `
    <figure class="figura">
      ${legenda(serie)}
      <svg viewBox="0 0 ${LARGHEZZA} ${ALTEZZA}" class="grafico" role="img" tabindex="0"
           aria-label="${proteggi(descrizione)}. Usa le frecce per leggere i valori">${disegno}</svg>
      <figcaption class="lettura" aria-live="polite">Tocca il grafico per leggere i valori</figcaption>
      ${numeri}
    </figure>`;
}

/** Gli stessi valori del grafico in una tabella, chiusa finché non serve. */
function tabellaNumeri(etichette, serie) {
  return `
    <details class="numeri">
      <summary>Vedi i numeri</summary>
      <table class="tabella">
        <thead><tr><th>Mese</th>${serie.map((s) => `<th>${proteggi(s.nome)}</th>`).join('')}</tr></thead>
        <tbody>${etichette.map((e, i) => `
          <tr><td>${proteggi(e)}</td>${serie.map((s) => `<td>${formattaEuroTondo(s.valori[i] || 0)}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
    </details>`;
}

/** Barra con gli angoli arrotondati solo in cima. */
function barra(x, h, larghezza, classe) {
  if (h <= 0) return '';
  const r = Math.min(3, h, larghezza / 2);
  const base = ALTO + AREA_A;
  return `<path class="${classe}" d="M${x} ${base}V${base - h + r}q0 ${-r} ${r} ${-r}h${larghezza - 2 * r}q${r} 0 ${r} ${r}V${base}z"/>`;
}

/**
 * Grafico a barre raggruppate.
 * @param {Object} opzioni
 * @param {string} opzioni.descrizione   per chi usa un lettore di schermo
 * @param {string[]} opzioni.etichette   es. ['gen', 'feb', ...]
 * @param {{nome:string, valori:number[], classe:string}[]} opzioni.serie
 *        valori in centesimi; classe = 'serie-attuale' o 'serie-precedente'
 * @param {boolean} [opzioni.conTabella]  aggiunge "Vedi i numeri"
 */
export function graficoBarre({ descrizione, etichette, serie, conTabella = true }) {
  const massimo = massimoTondo(Math.max(0, ...serie.flatMap((s) => s.valori)));
  const gruppo = AREA_L / etichette.length;
  const larghezzaBarra = Math.min(24, Math.max(2, (gruppo * 0.72) / serie.length));

  const colonne = etichette.map((etichetta, i) => {
    const inizio = SINISTRA + i * gruppo;
    const x = inizio + (gruppo - larghezzaBarra * serie.length) / 2;
    const barre = serie.map((s, j) => barra(
      x + j * larghezzaBarra, ((s.valori[i] || 0) / massimo) * AREA_A, larghezzaBarra - 1.5, s.classe,
    )).join('');
    const testo = `${etichetta} — ${serie.map((s) => `${s.nome}: ${formattaEuro(s.valori[i])}`).join(' · ')}`;
    return `<g>${zona(inizio, gruppo, testo)}${barre}
      <text x="${inizio + gruppo / 2}" y="${ALTEZZA - 6}" text-anchor="middle"
            class="testo-asse">${proteggi(etichetta)}</text></g>`;
  }).join('');

  return figura(descrizione, griglia(massimo) + colonne, serie, conTabella ? tabellaNumeri(etichette, serie) : '');
}

/**
 * Grafico a linee, un punto per giorno.
 * I valori null (giorni futuri) non vengono disegnati.
 * @param {{nome:string, valori:(number|null)[], classe:string}[]} opzioni.serie
 *        la prima è quella principale (con l'area colorata)
 * @param {{nome:string, valore:number}} [opzioni.limite]  linea tratteggiata
 */
export function graficoLinee({ descrizione, serie, limite }) {
  const giorni = Math.max(...serie.map((s) => s.valori.length));
  const massimo = massimoTondo(Math.max(limite?.valore || 0, ...serie.flatMap((s) => s.valori)));
  const passo = AREA_L / (giorni - 1);
  const x = (i) => SINISTRA + i * passo;
  const y = (v) => ALTO + AREA_A * (1 - v / massimo);

  const linee = [...serie].reverse().map((s) => {
    const noti = s.valori.filter((v) => v !== null);
    if (!noti.length) return '';
    const punti = noti.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L');
    const ultimo = noti.length - 1;
    const principale = s === serie[0];
    return `
      ${principale ? `<path class="area" d="M${x(0)} ${y(0)}L${punti}L${x(ultimo).toFixed(1)} ${y(0)}z"/>` : ''}
      <path class="linea ${s.classe}" d="M${punti}"/>
      ${principale ? `<circle class="punto" cx="${x(ultimo)}" cy="${y(noti[ultimo])}" r="5"/>` : ''}`;
  }).join('');

  const lineaLimite = limite ? `
    <line class="linea-limite" x1="${SINISTRA}" x2="${LARGHEZZA - DESTRA}" y1="${y(limite.valore)}" y2="${y(limite.valore)}"/>
    <text class="testo-asse" x="${SINISTRA + 4}" y="${y(limite.valore) < 26 ? y(limite.valore) + 14 : y(limite.valore) - 5}">${proteggi(limite.nome)} ${formattaEuroTondo(limite.valore)}</text>` : '';

  const zone = Array.from({ length: giorni }, (_, i) => {
    const valori = serie.filter((s) => s.valori[i] != null)
      .map((s) => `${s.nome}: ${formattaEuro(s.valori[i])}`).join(' · ');
    return valori ? zona(x(i) - passo / 2, passo, `Giorno ${i + 1} — ${valori}`) : '';
  }).join('');

  const etichette = [1, 5, 10, 15, 20, 25, giorni].map((g) => `
    <text class="testo-asse" x="${x(g - 1)}" y="${ALTEZZA - 6}" text-anchor="middle">${g}</text>`).join('');

  return figura(descrizione, griglia(massimo) + zone + lineaLimite + linee + etichette, serie);
}

/**
 * Grafico a ciambella. Oltre i 7 spicchi, i più piccoli
 * diventano uno solo ("Altre").
 * @param {{nome:string, valore:number, colore:string}[]} segmenti
 *        in centesimi, dal più grande al più piccolo
 */
export function graficoCiambella(segmenti) {
  const totale = segmenti.reduce((t, s) => t + s.valore, 0);
  if (!totale) return '';

  let spicchi = segmenti;
  if (segmenti.length > 7) {
    const resto = segmenti.slice(6);
    spicchi = [...segmenti.slice(0, 6), {
      nome: 'Altre', colore: '#8a9893', valore: resto.reduce((t, s) => t + s.valore, 0),
    }];
  }

  const raggio = 82;
  const circonferenza = 2 * Math.PI * raggio;
  let progresso = 0;

  // Ogni spicchio è un cerchio "tratteggiato": il trattino è lungo
  // quanto la sua percentuale (meno 2 di spazio), e parte dove
  // finisce il precedente
  const archi = spicchi.map((s) => {
    const lunghezza = (s.valore / totale) * circonferenza;
    const visibile = spicchi.length > 1 ? Math.max(lunghezza - 2, 0.8) : lunghezza;
    const arco = `<circle r="${raggio}" cx="100" cy="100" fill="none" stroke="${proteggi(s.colore)}"
      stroke-width="22" stroke-dasharray="${visibile} ${circonferenza - visibile}"
      stroke-dashoffset="${-progresso}" transform="rotate(-90 100 100)">
      <title>${proteggi(s.nome)}: ${formattaEuro(s.valore)}</title></circle>`;
    progresso += lunghezza;
    return arco;
  }).join('');

  return `
    <svg viewBox="0 0 200 200" class="grafico ciambella" role="img" aria-label="Spese per categoria">
      ${archi}
      <text x="100" y="92" text-anchor="middle" class="testo-asse">Totale</text>
      <text x="100" y="116" text-anchor="middle" class="totale-ciambella">${formattaEuroTondo(totale)}</text>
    </svg>`;
}

/** Mostra i valori di una colonna. Vale per tutti i grafici. */
function mostraColonna(zonaToccata) {
  if (!zonaToccata) return;
  const figuraToccata = zonaToccata.closest('.figura');
  figuraToccata.querySelector('.zona.scelta')?.classList.remove('scelta');
  zonaToccata.classList.add('scelta');
  figuraToccata.querySelector('.lettura').textContent = zonaToccata.dataset.lettura;
}
function leggiColonna(evento) {
  mostraColonna(evento.target.closest?.('.zona'));
}

/** Frecce destra e sinistra sul grafico scelto con la tastiera. */
function frecce(evento) {
  const passo = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
  const grafico = evento.target.closest?.('.figura .grafico');
  if (!passo || !grafico) return;
  evento.preventDefault();
  const zone = [...grafico.querySelectorAll('.zona')];
  const attuale = zone.findIndex((z) => z.classList.contains('scelta'));
  mostraColonna(zone[Math.max(0, Math.min(zone.length - 1, attuale + passo))]);
}

if (typeof document !== 'undefined') {
  document.addEventListener('keydown', frecce);
  document.addEventListener('pointerover', leggiColonna);
  document.addEventListener('click', leggiColonna);
}
