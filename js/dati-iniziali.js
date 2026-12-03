/* ==========================================================
   DATI INIZIALI - le categorie di partenza
   ----------------------------------------------------------
   Vengono copiate nel database SOLO al primo avvio.
   Dopo puoi modificarle dall'app (Altro → Categorie):
   cambiare questo file non tocca le categorie già salvate.

   Ogni categoria ha:
   - id:      codice interno, non cambia mai (anche se rinomini)
   - nome:    il nome mostrato
   - icona:   un'emoji
   - colore:  usato nei grafici (Tappa 8)
   - ordine:  posizione nell'elenco
   - nascosta: true = non compare più nel modulo, ma resta nello storico
   - sottocategorie: elenco facoltativo
   ========================================================== */

/** Piccolo aiuto per scrivere le sottocategorie in modo compatto. */
function sotto(id, nome) {
  return { id, nome, nascosta: false };
}

export const CATEGORIE_INIZIALI = [
  {
    id: 'casa', nome: 'Casa', icona: '🏠', colore: '#0f766e', ordine: 1, nascosta: false,
    sottocategorie: [
      sotto('mutuo', 'Mutuo'),
      sotto('assicurazione-casa', 'Assicurazione casa'),
      sotto('condominio', 'Condominio'),
      sotto('manutenzione', 'Manutenzione'),
      sotto('arredamento', 'Arredamento'),
    ],
  },
  {
    id: 'bollette', nome: 'Bollette', icona: '💡', colore: '#ca8a04', ordine: 2, nascosta: false,
    sottocategorie: [
      sotto('luce', 'Luce'),
      sotto('acqua', 'Acqua'),
      sotto('internet', 'Internet'),
      sotto('cellulare', 'Cellulare'),
      sotto('rifiuti', 'Rifiuti (TARI)'),
    ],
  },
  {
    id: 'auto', nome: 'Auto', icona: '🚗', colore: '#2563eb', ordine: 3, nascosta: false,
    sottocategorie: [
      sotto('carburante', 'Carburante'),
      sotto('bollo', 'Bollo'),
      sotto('assicurazione-auto', 'Assicurazione'),
      sotto('manutenzione-auto', 'Manutenzione e riparazioni'),
      sotto('pedaggi', 'Pedaggi e parcheggi'),
    ],
  },
  {
    id: 'spesa', nome: 'Spesa alimentare', icona: '🛒', colore: '#16a34a', ordine: 4, nascosta: false,
    sottocategorie: [],
  },
  {
    id: 'abbonamenti', nome: 'Abbonamenti', icona: '🎟️', colore: '#9333ea', ordine: 5, nascosta: false,
    sottocategorie: [
      sotto('palestra', 'Palestra'),
      sotto('streaming', 'Streaming'),
    ],
  },
  {
    id: 'ristoranti', nome: 'Ristoranti e uscite', icona: '🍽️', colore: '#ea580c', ordine: 6, nascosta: false,
    sottocategorie: [],
  },
  {
    id: 'viaggi', nome: 'Viaggi', icona: '✈️', colore: '#0891b2', ordine: 7, nascosta: false,
    sottocategorie: [],
  },
  {
    id: 'vestiti', nome: 'Vestiti', icona: '👕', colore: '#db2777', ordine: 8, nascosta: false,
    sottocategorie: [],
  },
  {
    id: 'salute', nome: 'Salute', icona: '💊', colore: '#dc2626', ordine: 9, nascosta: false,
    sottocategorie: [
      sotto('farmacia', 'Farmacia'),
      sotto('visite', 'Visite mediche'),
    ],
  },
  {
    id: 'tasse', nome: 'Tasse', icona: '🧾', colore: '#4b5563', ordine: 10, nascosta: false,
    sottocategorie: [
      sotto('imu', 'IMU'),
      sotto('altre-imposte', 'Altre imposte'),
    ],
  },
  {
    id: 'altro', nome: 'Altro', icona: '📦', colore: '#78716c', ordine: 11, nascosta: false,
    sottocategorie: [],
  },
];

/* ----------------------------------------------------------
   TIPI DI MOVIMENTO
   Ogni categoria (e quindi ogni movimento salvato) ha un tipo:
   - 'spesa'        → soldi spesi (il tipo predefinito: le
                      categorie senza "tipo" sono spese)
   - 'entrata'      → soldi ricevuti (stipendio, rimborsi…)
   - 'investimento' → soldi messi da parte e investiti: non
                      contano come spese, ma riducono quello
                      che "rimane" a fine mese
   ---------------------------------------------------------- */
export const TIPI_MOVIMENTO = [
  { id: 'spesa', nome: 'Spesa', icona: '💸' },
  { id: 'entrata', nome: 'Entrata', icona: '💰' },
  { id: 'investimento', nome: 'Investimento', icona: '📈' },
];

/** Il tipo di una categoria o di un movimento ('spesa' se non indicato). */
export function tipoDi(oggetto) {
  return oggetto?.tipo || 'spesa';
}

/**
 * Categorie aggiunte nella versione 2 dell'app (entrate e
 * investimenti). Vengono inserite una sola volta anche nelle
 * app già in uso, senza toccare le categorie esistenti.
 */
export const CATEGORIE_ENTRATE_INVESTIMENTI = [
  {
    id: 'stipendio', nome: 'Stipendio', icona: '💼', colore: '#15803d', tipo: 'entrata', nascosta: false,
    sottocategorie: [],
  },
  {
    id: 'bonus', nome: 'Tredicesima e bonus', icona: '🎁', colore: '#65a30d', tipo: 'entrata', nascosta: false,
    sottocategorie: [
      sotto('tredicesima', 'Tredicesima'),
      sotto('quattordicesima', 'Quattordicesima'),
      sotto('premi', 'Premi e bonus'),
    ],
  },
  {
    id: 'rimborsi', nome: 'Rimborsi', icona: '↩️', colore: '#0d9488', tipo: 'entrata', nascosta: false,
    sottocategorie: [],
  },
  {
    id: 'altre-entrate', nome: 'Altre entrate', icona: '💰', colore: '#4d7c0f', tipo: 'entrata', nascosta: false,
    sottocategorie: [],
  },
  {
    id: 'investimenti', nome: 'Investimenti', icona: '📈', colore: '#7c3aed', tipo: 'investimento', nascosta: false,
    sottocategorie: [
      sotto('pac', 'PAC / ETF'),
      sotto('fondo-pensione', 'Fondo pensione'),
      sotto('conto-deposito', 'Conto deposito'),
      sotto('altri-investimenti', 'Altro'),
    ],
  },
];

/** Metodi di pagamento proposti nel modulo (campo facoltativo). */
export const METODI_PAGAMENTO = [
  'Carta',
  'Bancomat',
  'Contanti',
  'Bonifico',
  'Addebito in conto',
  'Altro',
];

/** Metodo già selezionato quando apri il modulo. */
export const METODO_PREDEFINITO = 'Carta';
