/* ==========================================================
   SERVIZIO BILANCIO - entrate, spese, investimenti
   ----------------------------------------------------------
   Nel database i movimenti stanno tutti nello stesso archivio
   ("spese"); il campo "tipo" dice cosa sono:
   'spesa' (o nessun tipo, per quelle vecchie), 'entrata',
   'investimento'.

   IL BILANCIO
     Entrate − Spese − Investito = Rimasto

   Gli investimenti NON sono spese (sono soldi messi da parte),
   ma li togliamo da quello che "rimane" sul conto.
   ========================================================== */

import { tipoDi } from '../dati-iniziali.js';

/** Solo i movimenti di un certo tipo. */
export function diTipo(movimenti, tipo) {
  return movimenti.filter((m) => tipoDi(m) === tipo);
}

/** Somma degli importi (in centesimi). */
export function totale(movimenti) {
  return movimenti.reduce((somma, m) => somma + m.importo, 0);
}

/**
 * Calcola il bilancio di un gruppo di movimenti.
 * @returns {{entrate:number, spese:number, investito:number,
 *            rimasto:number, percentualeRisparmio:number|null}}
 *   percentualeRisparmio = quanto delle entrate NON è stato speso
 *   (investito + rimasto), es. 25 = hai tenuto il 25%.
 */
export function bilancio(movimenti) {
  const entrate = totale(diTipo(movimenti, 'entrata'));
  const spese = totale(diTipo(movimenti, 'spesa'));
  const investito = totale(diTipo(movimenti, 'investimento'));
  const rimasto = entrate - spese - investito;
  return {
    entrate,
    spese,
    investito,
    rimasto,
    percentualeRisparmio: entrate ? Math.round(((entrate - spese) / entrate) * 100) : null,
  };
}
