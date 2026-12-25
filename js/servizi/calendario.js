/* ==========================================================
   SERVIZIO CALENDARIO - scadenze nel Calendario dell'iPhone
   ----------------------------------------------------------
   Crea un file ".ics": il formato standard dei calendari
   (lo capiscono Calendario di iPhone, Outlook, Google...).

   Ogni ricorrenza attiva diventa un evento "tutto il giorno"
   che si ripete (es. ogni mese), con un AVVISO alle 9:00
   del giorno di preavviso scelto.

   Gli avvisi li manda il Calendario dell'iPhone: arrivano
   anche ad app chiusa e senza internet.

   NB: il Calendario non "sincronizza" il file. Se aggiungi o
   modifichi una ricorrenza, esporta di nuovo. Per evitare
   doppioni conviene usare un calendario dedicato
   (es. "Scadenze spese") da svuotare prima di reimportare.
   ========================================================== */

import { leggiTutti } from '../db.js';
import { formattaEuro, oggi } from '../utils.js';
import { tipoDi } from '../dati-iniziali.js';
import { informa } from '../componenti.js';
import { consegnaFile } from './backup.js';

/** "2026-12-02" → "20261202" (formato date del calendario) */
function dataICS(testo) {
  return testo.replace(/-/g, '');
}

/** Giorno dopo, per la fine dell'evento "tutto il giorno". */
function giornoDopo(testo) {
  const [a, m, g] = testo.split('-').map(Number);
  const d = new Date(a, m - 1, g + 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** Protegge virgole, punti e virgola e "a capo" come vuole il formato. */
function testoICS(testo) {
  return String(testo || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Il formato vuole righe di massimo 75 byte: quelle più lunghe
 * vanno "piegate" andando a capo e iniziando con uno spazio.
 */
function piegaRiga(riga) {
  const codifica = new TextEncoder();
  if (codifica.encode(riga).length <= 75) return riga;
  const pezzi = [];
  let attuale = '';
  for (const carattere of riga) {
    if (codifica.encode(attuale + carattere).length > (pezzi.length ? 74 : 75)) {
      pezzi.push(attuale);
      attuale = '';
    }
    attuale += carattere;
  }
  pezzi.push(attuale);
  return pezzi.join('\r\n ');
}

/** La regola di ripetizione dell'evento. */
function regolaRipetizione(r) {
  const parti = r.frequenza === 12
    ? ['FREQ=YEARLY']
    : ['FREQ=MONTHLY', `INTERVAL=${r.frequenza}`];
  // Giorni 29-31 non esistono in tutti i mesi: usiamo "ultimo del mese"
  if (r.frequenza !== 12 && r.giorno >= 29) parti.push('BYMONTHDAY=-1');
  if (r.fine) parti.push(`UNTIL=${dataICS(r.fine)}`);
  return parti.join(';');
}

/**
 * Momento dell'avviso, rispetto all'inizio dell'evento (mezzanotte).
 * Preavviso 3 giorni → 3 giorni prima alle 9:00 → -PT63H
 */
function momentoAvviso(preavviso) {
  const ore = (preavviso || 0) * 24 - 9;
  return ore <= 0 ? `PT${-ore}H` : `-PT${ore}H`;
}

/** Crea il testo del file .ics con tutte le ricorrenze attive. */
export async function creaCalendario() {
  const ricorrenze = (await leggiTutti('ricorrenze')).filter((r) => r.attiva);
  const categorie = new Map((await leggiTutti('categorie')).map((c) => [c.id, c]));
  const ICONE = { spesa: '💶', entrata: '💰', investimento: '📈' };
  const adesso = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

  const righe = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gestione Spese//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Scadenze spese',
  ];

  for (const r of ricorrenze) {
    const importo = r.importo ? ` (${formattaEuro(r.importo)})` : '';
    const descrizione = r.tipo === 'automatica'
      ? 'Addebito automatico: l\'app registra la spesa da sola.'
      : 'Ricordati di registrare il pagamento in Gestione Spese.';
    righe.push(
      'BEGIN:VEVENT',
      `UID:ricorrenza-${r.id}@gestione-spese`,
      `DTSTAMP:${adesso}`,
      `DTSTART;VALUE=DATE:${dataICS(r.prossimaScadenza)}`,
      `DTEND;VALUE=DATE:${giornoDopo(r.prossimaScadenza)}`,
      `SUMMARY:${testoICS(`${ICONE[tipoDi(categorie.get(r.categoriaId))]} ${r.nome}${importo}`)}`,
      `DESCRIPTION:${testoICS(descrizione)}`,
      `RRULE:${regolaRipetizione(r)}`,
      'TRANSP:TRANSPARENT', // non risulta "occupato" nel calendario
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${testoICS(`Scadenza: ${r.nome}`)}`,
      `TRIGGER:${momentoAvviso(r.preavviso)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }

  righe.push('END:VCALENDAR');
  return { testo: righe.map(piegaRiga).join('\r\n') + '\r\n', quante: ricorrenze.length };
}

/** Crea il file e lo consegna (iPhone: Condividi → Calendario). */
export async function esportaCalendario() {
  const { testo, quante } = await creaCalendario();
  if (!quante) {
    await informa('Niente da esportare', 'Non ci sono spese ricorrenti attive.');
    return false;
  }
  return consegnaFile(new File([testo], `scadenze-spese-${oggi()}.ics`, { type: 'text/calendar' }));
}
