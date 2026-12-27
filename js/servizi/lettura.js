/* ==========================================================
   SERVIZIO LETTURA - estrae il testo da PDF e foto
   ----------------------------------------------------------
   Due strade, entrambe GRATUITE e SUL DISPOSITIVO (niente
   viene inviato su internet):

   1. PDF "digitali" (bollette scaricate dall'area clienti):
      contengono già il testo. Lo legge pdf.js (di Mozilla).
      Preciso e veloce.

   2. FOTO (scontrini) e PDF "scansionati" (solo immagine):
      il testo va "riconosciuto" guardando l'immagine (OCR).
      Lo fa Tesseract.js. Più lento (5-20 secondi) e meno
      preciso, soprattutto con foto storte o scontrini sbiaditi.

   Le librerie sono nella cartella lib/ e vengono caricate
   solo la prima volta che servono.

   Consigli per foto migliori: scontrino ben disteso, luce
   uniforme, inquadrato dritto e riempiendo la foto.
   ========================================================== */

import { analizzaTesto } from './analisi-testo.js';

// Indirizzi delle librerie (relativi alla pagina dell'app)
const percorso = (p) => new URL(p, document.baseURI).href;
const PDFJS = percorso('lib/pdfjs/pdf.min.js');
const PDFJS_WORKER = percorso('lib/pdfjs/pdf.worker.min.js');
const TESSERACT = percorso('lib/tesseract/tesseract.min.js');

// Sotto questa quantità di testo, un PDF è considerato "scansionato"
const MINIMO_CARATTERI_PDF = 40;

let lavoratoreOCR = null; // Tesseract viene preparato una volta sola


/** Carica uno script esterno (una volta sola). */
const scriptCaricati = new Map();
function caricaScript(url) {
  if (!scriptCaricati.has(url)) {
    scriptCaricati.set(url, new Promise((risolvi, rifiuta) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = risolvi;
      script.onerror = () => rifiuta(new Error(`Impossibile caricare ${url}`));
      document.head.appendChild(script);
    }));
  }
  return scriptCaricati.get(url);
}


/* ---------- PDF ---------- */

export async function apriPdf(file) {
  await caricaScript(PDFJS);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const dati = new Uint8Array(await file.arrayBuffer());
  return window.pdfjsLib.getDocument({ data: dati }).promise;
}

/**
 * Estrae il testo da un PDF, ricostruendo le righe:
 * pdf.js restituisce "pezzi" di testo con la loro posizione;
 * quelli alla stessa altezza formano una riga.
 */
async function testoDaPdf(pdf, avanzamento) {
  const pagine = Math.min(pdf.numPages, 5); // le prime 5 pagine bastano
  const righeTotali = [];

  for (let n = 1; n <= pagine; n += 1) {
    avanzamento(`Lettura pagina ${n} di ${pagine}…`, Math.round((n / pagine) * 100));
    const pagina = await pdf.getPage(n);
    const contenuto = await pagina.getTextContent();

    const perAltezza = new Map();
    for (const pezzo of contenuto.items) {
      if (!pezzo.str || !pezzo.str.trim()) continue;
      const y = Math.round(pezzo.transform[5] / 3) * 3; // tolleranza di 3 punti
      if (!perAltezza.has(y)) perAltezza.set(y, []);
      perAltezza.get(y).push({ x: pezzo.transform[4], testo: pezzo.str });
    }
    // Dall'alto in basso (y più grande = più in alto), poi da sinistra a destra
    [...perAltezza.entries()]
      .sort((a, b) => b[0] - a[0])
      .forEach(([, pezzi]) => righeTotali.push(pezzi.sort((a, b) => a.x - b.x).map((p) => p.testo).join(' ')));
  }
  return righeTotali.join('\n');
}

/** Disegna la prima pagina di un PDF come immagine (per l'OCR). */
async function primaPaginaComeImmagine(pdf) {
  const pagina = await pdf.getPage(1);
  const vista = pagina.getViewport({ scale: 2.5 });
  const tela = document.createElement('canvas');
  tela.width = vista.width;
  tela.height = vista.height;
  await pagina.render({ canvasContext: tela.getContext('2d'), viewport: vista }).promise;
  return tela;
}


/* ---------- OCR ---------- */

/**
 * Prepara la foto per l'OCR: dimensione adatta, bianco e nero,
 * contrasto aumentato. Aiuta molto con gli scontrini.
 */
async function preparaImmagine(sorgente) {
  let immagine = sorgente;
  if (sorgente instanceof Blob) {
    immagine = await createImageBitmap(sorgente, { imageOrientation: 'from-image' })
      .catch(() => createImageBitmap(sorgente));
  }
  const latoLungo = Math.max(immagine.width, immagine.height);
  const scala = Math.min(2, 2200 / latoLungo); // né troppo piccola né enorme
  const tela = document.createElement('canvas');
  tela.width = Math.round(immagine.width * scala);
  tela.height = Math.round(immagine.height * scala);
  const ctx = tela.getContext('2d');
  ctx.drawImage(immagine, 0, 0, tela.width, tela.height);

  const pixel = ctx.getImageData(0, 0, tela.width, tela.height);
  const d = pixel.data;
  for (let i = 0; i < d.length; i += 4) {
    const grigio = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const contrastato = Math.max(0, Math.min(255, (grigio - 128) * 1.5 + 128));
    d[i] = contrastato;
    d[i + 1] = contrastato;
    d[i + 2] = contrastato;
  }
  ctx.putImageData(pixel, 0, 0);
  return tela;
}

/** Prepara Tesseract con la lingua italiana (una volta sola). */
async function preparaOCR(avanzamento) {
  if (lavoratoreOCR) return lavoratoreOCR;
  avanzamento('Preparazione del riconoscimento testo…', 0);
  await caricaScript(TESSERACT);
  lavoratoreOCR = await window.Tesseract.createWorker('ita', 1, {
    workerPath: percorso('lib/tesseract/worker.min.js'),
    corePath: percorso('lib/tesseract/core/'),
    langPath: percorso('lib/tesseract/lang'),
    gzip: true,
    logger: (m) => {
      if (m.status === 'recognizing text') {
        avanzamento('Riconoscimento del testo…', Math.round(m.progress * 100));
      } else if (m.status) {
        avanzamento('Preparazione del riconoscimento testo…', Math.round((m.progress || 0) * 100));
      }
    },
  });
  return lavoratoreOCR;
}

async function testoDaImmagine(sorgente, avanzamento) {
  const lavoratore = await preparaOCR(avanzamento);
  avanzamento('Miglioramento dell\'immagine…', 0);
  const tela = await preparaImmagine(sorgente);
  avanzamento('Riconoscimento del testo…', 0);
  const { data } = await lavoratore.recognize(tela);
  return data.text;
}


/* ---------- Funzione principale ---------- */

/**
 * Legge un file (PDF o immagine) e restituisce i dati trovati:
 * { importo, data, fornitore, periodoDal, periodoAl,
 *   categoriaId, sottocategoriaId, descrizione, testo }
 *
 * @param {Blob} file
 * @param {Object} opzioni
 * @param {Array} opzioni.categorie
 * @param {Array} opzioni.spesePassate
 * @param {(testo: string, percentuale?: number) => void} opzioni.avanzamento
 */
export async function leggiDatiDaFile(file, { categorie, spesePassate, avanzamento = () => {} }) {
  let testo = '';
  let eScontrino = true;

  if (file.type === 'application/pdf') {
    avanzamento('Apertura del PDF…', 0);
    const pdf = await apriPdf(file);
    testo = await testoDaPdf(pdf, avanzamento);
    eScontrino = false;

    // PDF scansionato (senza testo): passiamo all'OCR della prima pagina
    if (testo.replace(/\s/g, '').length < MINIMO_CARATTERI_PDF) {
      avanzamento('Il PDF è una scansione: riconoscimento del testo…', 0);
      testo = await testoDaImmagine(await primaPaginaComeImmagine(pdf), avanzamento);
    }
  } else if (file.type.startsWith('image/')) {
    testo = await testoDaImmagine(file, avanzamento);
  } else {
    throw new Error('Formato non supportato: usa una foto o un PDF');
  }

  avanzamento('Analisi dei dati…', 100);
  const risultato = analizzaTesto(testo, { eScontrino, categorie, spesePassate });
  return { ...risultato, testo };
}
