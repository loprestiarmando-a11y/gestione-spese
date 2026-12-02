/* ==========================================================
   SERVIZIO ALLEGATI - foto e PDF collegati alle spese
   ----------------------------------------------------------
   Gli allegati sono salvati nell'archivio "allegati" del
   database, come "Blob" (il contenuto binario del file).
   Ogni spesa può avere un allegato: spesa.allegatoId.

   Le FOTO vengono rimpicciolite (lato lungo max 1600 pixel)
   e salvate in JPEG: da 3-5 MB diventano circa 200-400 KB,
   restando ben leggibili. I PDF restano originali.
   ========================================================== */

import { leggi, salva, elimina } from '../db.js';
import { apriFinestra } from '../componenti.js';
import { proteggi } from '../utils.js';

const LATO_MASSIMO = 1600;   // pixel
const QUALITA_JPEG = 0.8;    // da 0 a 1

/** "1536000" → "1,5 MB" */
export function formattaDimensione(byte) {
  if (byte < 1024) return `${byte} B`;
  if (byte < 1024 * 1024) return `${Math.round(byte / 1024)} KB`;
  return `${(byte / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Carica un'immagine da un file, in un formato disegnabile. */
async function caricaImmagine(file) {
  // createImageBitmap rispetta l'orientamento delle foto del telefono
  if (window.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // alcuni browser non accettano le opzioni: proviamo il metodo classico
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Rimpicciolisce una foto e la converte in JPEG. */
async function comprimiImmagine(file) {
  const immagine = await caricaImmagine(file);
  const scala = Math.min(1, LATO_MASSIMO / Math.max(immagine.width, immagine.height));
  const tela = document.createElement('canvas');
  tela.width = Math.round(immagine.width * scala);
  tela.height = Math.round(immagine.height * scala);
  tela.getContext('2d').drawImage(immagine, 0, 0, tela.width, tela.height);
  return new Promise((risolvi) => tela.toBlob(risolvi, 'image/jpeg', QUALITA_JPEG));
}

/**
 * Prepara un file scelto dall'utente per essere salvato.
 * NON lo salva ancora: il salvataggio avviene solo quando
 * confermi la spesa (così se annulli non resta nulla in giro).
 */
export async function preparaAllegato(file) {
  const eImmagine = file.type.startsWith('image/');
  let blob = file;
  let nome = file.name || 'allegato';
  let tipo = file.type || 'application/octet-stream';

  if (eImmagine) {
    try {
      blob = await comprimiImmagine(file);
      nome = nome.replace(/\.[^.]+$/, '') + '.jpg';
      tipo = 'image/jpeg';
    } catch (errore) {
      // Se la compressione fallisce (formato strano) teniamo l'originale
      console.warn('Compressione non riuscita, salvo l\'originale', errore);
      blob = file;
    }
  }

  return {
    nome,
    tipo,
    blob,
    dimensione: blob.size,
    originale: file, // il file non compresso, utile per la lettura automatica
  };
}

/** Salva un allegato preparato e restituisce il suo id. */
export function salvaAllegato({ nome, tipo, blob, dimensione }) {
  return salva('allegati', {
    nome, tipo, blob, dimensione, creatoIl: new Date().toISOString(),
  });
}

export function leggiAllegato(id) {
  return leggi('allegati', id);
}

export function eliminaAllegato(id) {
  return elimina('allegati', id);
}

/**
 * Mostra un allegato: le foto dentro l'app, i PDF nel
 * visualizzatore del telefono/computer (nuova scheda).
 */
export function mostraAllegato(allegato) {
  const url = URL.createObjectURL(allegato.blob);

  if (allegato.tipo.startsWith('image/')) {
    const finestra = apriFinestra(`
      <p class="finestra-titolo">${proteggi(allegato.nome)}</p>
      <img src="${url}" alt="Allegato" class="anteprima-grande">`);
    // Libera la memoria quando la finestra viene chiusa
    new MutationObserver((_, osservatore) => {
      if (!document.body.contains(finestra)) {
        URL.revokeObjectURL(url);
        osservatore.disconnect();
      }
    }).observe(document.body, { childList: true });
    return;
  }

  // PDF e altri file: li apriamo con il visualizzatore del sistema
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.download = allegato.tipo === 'application/pdf' ? '' : allegato.nome;
  if (!link.download) link.removeAttribute('download');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
