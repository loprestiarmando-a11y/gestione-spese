/* ==========================================================
   SERVIZIO CATEGORIE
   ----------------------------------------------------------
   Funzioni per leggere le categorie dal database nel modo
   in cui servono alle schermate.
   ========================================================== */

import { leggiTutti } from '../db.js';
import { tipoDi } from '../dati-iniziali.js';

/**
 * Le categorie, nell'ordine scelto (campo "ordine").
 * @param {string} [tipo]  'spesa', 'entrata' o 'investimento':
 *                         se indicato, solo le categorie di quel tipo
 */
export async function caricaCategorie(tipo) {
  const categorie = await leggiTutti('categorie');
  return categorie
    .filter((c) => !tipo || tipoDi(c) === tipo)
    .sort((a, b) => a.ordine - b.ordine);
}

/**
 * Le categorie in una "mappa" per trovarle al volo dall'id.
 * Esempio: mappa.get('auto') → { nome: 'Auto', icona: '🚗', ... }
 */
export async function mappaCategorie() {
  const categorie = await caricaCategorie();
  return new Map(categorie.map((c) => [c.id, c]));
}

/** Nome della sottocategoria (o '' se non c'è). */
export function nomeSottocategoria(categoria, sottocategoriaId) {
  if (!categoria || !sottocategoriaId) return '';
  const sotto = categoria.sottocategorie.find((s) => s.id === sottocategoriaId);
  return sotto ? sotto.nome : '';
}

/**
 * Crea un id interno a partire da un nome, unico rispetto a quelli
 * già usati. "Animali domestici" → "animali-domestici"
 * (se esiste già → "animali-domestici-2", e così via).
 */
export function creaId(nome, idGiaUsati) {
  const base = nome
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // toglie gli accenti
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'categoria';

  let id = base;
  let numero = 2;
  while (idGiaUsati.includes(id)) {
    id = `${base}-${numero}`;
    numero += 1;
  }
  return id;
}

/**
 * Una piccola "etichetta" HTML con icona e nome della categoria
 * (e della sottocategoria, se c'è). Usata negli elenchi.
 */
export function descriviCategoria(categoria, sottocategoriaId) {
  if (!categoria) return 'Categoria eliminata';
  const sotto = nomeSottocategoria(categoria, sottocategoriaId);
  return sotto ? `${categoria.nome} · ${sotto}` : categoria.nome;
}
