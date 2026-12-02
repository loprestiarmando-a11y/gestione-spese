/* ==========================================================
   SERVIZIO GRAFICI - disegna grafici semplici in SVG
   ----------------------------------------------------------
   SVG è un formato di disegno che il browser capisce
   direttamente: non serve nessuna libreria esterna.
   Due tipi di grafico:
   - graficoBarre:     barre affiancate (es. 2026 contro 2025)
   - graficoCiambella: torta con il buco (es. spese per categoria)

   I grafici si adattano alla larghezza dello schermo e usano i
   colori del tema (chiaro/scuro).
   ========================================================== */

import { proteggi, formattaEuro } from '../utils.js';

/** Arrotonda il massimo dell'asse a un numero "tondo" (es. 873 → 1000). */
function massimoTondo(valore) {
  if (valore <= 0) return 1;
  const potenza = 10 ** Math.floor(Math.log10(valore));
  const passi = [1, 2, 2.5, 5, 10];
  return passi.map((p) => p * potenza).find((v) => v >= valore);
}

/** "125000" centesimi → "1,3k" (etichette compatte dell'asse) */
function euroCompatti(centesimi) {
  const euro = centesimi / 100;
  if (euro >= 1000) return `${(euro / 1000).toFixed(euro >= 10000 ? 0 : 1).replace('.', ',')}k`;
  return String(Math.round(euro));
}

/**
 * Grafico a barre raggruppate.
 * @param {Object} opzioni
 * @param {string[]} opzioni.etichette   es. ['gen', 'feb', ...]
 * @param {{nome:string, valori:number[], classe:string}[]} opzioni.serie
 *        valori in centesimi; classe = 'serie-attuale' o 'serie-precedente'
 */
export function graficoBarre({ etichette, serie }) {
  // Misure "interne" del disegno: il browser lo adatta allo schermo.
  // Una larghezza piccola (380) rende le scritte leggibili sul telefono.
  const larghezza = 380;
  const altezza = 200;
  const margineSinistro = 34;
  const margineBasso = 24;
  const areaL = larghezza - margineSinistro - 8;
  const areaA = altezza - margineBasso - 10;

  const massimo = massimoTondo(Math.max(0, ...serie.flatMap((s) => s.valori)));
  const larghezzaGruppo = areaL / etichette.length;
  const larghezzaBarra = Math.max(2, (larghezzaGruppo * 0.75) / serie.length);

  // Linee orizzontali di riferimento (0, 25%, 50%, 75%, 100%)
  const griglia = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const y = 10 + areaA * (1 - f);
    return `<line x1="${margineSinistro}" x2="${larghezza - 8}" y1="${y}" y2="${y}" class="linea-griglia"/>
      <text x="${margineSinistro - 6}" y="${y + 4}" text-anchor="end" class="testo-asse">${euroCompatti(massimo * f)}</text>`;
  }).join('');

  const barre = etichette.map((etichetta, i) => {
    const xGruppo = margineSinistro + i * larghezzaGruppo + (larghezzaGruppo - larghezzaBarra * serie.length) / 2;
    const rettangoli = serie.map((s, j) => {
      const valore = s.valori[i] || 0;
      const h = (valore / massimo) * areaA;
      return `<rect x="${xGruppo + j * larghezzaBarra}" y="${10 + areaA - h}" width="${larghezzaBarra - 1}"
        height="${h}" rx="2" class="${s.classe}"><title>${proteggi(s.nome)} · ${proteggi(etichetta)}: ${formattaEuro(valore)}</title></rect>`;
    }).join('');
    return `${rettangoli}
      <text x="${margineSinistro + i * larghezzaGruppo + larghezzaGruppo / 2}" y="${altezza - 6}"
        text-anchor="middle" class="testo-asse">${proteggi(etichetta.charAt(0).toUpperCase())}</text>`;
  }).join('');

  const legenda = serie.length > 1 ? `
    <div class="legenda">
      ${serie.map((s) => `<span><i class="${s.classe}"></i>${proteggi(s.nome)}</span>`).join('')}
    </div>` : '';

  return `
    <svg viewBox="0 0 ${larghezza} ${altezza}" class="grafico" role="img"
         aria-label="Grafico a barre">${griglia}${barre}</svg>
    ${legenda}`;
}

/**
 * Grafico a ciambella.
 * @param {{nome:string, valore:number, colore:string}[]} segmenti  (centesimi)
 */
export function graficoCiambella(segmenti) {
  const totale = segmenti.reduce((t, s) => t + s.valore, 0);
  if (!totale) return '';

  const raggio = 70;
  const spessore = 26;
  const circonferenza = 2 * Math.PI * raggio;
  let progresso = 0;

  // Ogni segmento è un cerchio "tratteggiato": il trattino è lungo
  // quanto la sua percentuale, e parte dove finisce il precedente
  const archi = segmenti.map((s) => {
    const lunghezza = (s.valore / totale) * circonferenza;
    const arco = `<circle r="${raggio}" cx="100" cy="100" fill="none" stroke="${proteggi(s.colore)}"
      stroke-width="${spessore}" stroke-dasharray="${lunghezza} ${circonferenza - lunghezza}"
      stroke-dashoffset="${-progresso}" transform="rotate(-90 100 100)">
      <title>${proteggi(s.nome)}: ${formattaEuro(s.valore)}</title></circle>`;
    progresso += lunghezza;
    return arco;
  }).join('');

  return `
    <svg viewBox="0 0 200 200" class="grafico ciambella" role="img" aria-label="Spese per categoria">
      ${archi}
      <text x="100" y="96" text-anchor="middle" class="testo-asse">Totale</text>
      <text x="100" y="116" text-anchor="middle" class="totale-ciambella">${formattaEuro(totale)}</text>
    </svg>`;
}
