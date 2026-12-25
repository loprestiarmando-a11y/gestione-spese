/* ==========================================================
   SCHERMATA: BACKUP ED ESPORTAZIONE   (Altro → Backup)
   ----------------------------------------------------------
   - Salva backup (JSON, con o senza allegati)
   - Ripristina da un backup
   - Esporta per Excel (CSV)
   - Cancella tutti i dati (zona pericolosa)
   ========================================================== */

import { leggiTutti, sostituisciTutto, leggiImpostazione } from '../db.js';
import {
  preparaBackup, consegnaFile, segnaBackupFatto, eDispositivoTouch, esportaCSV, leggiFileBackup, ripristinaBackup,
} from '../servizi/backup.js';
import { formattaDimensione } from '../servizi/allegati.js';
import { chiediConferma, chiediTesto, informa } from '../componenti.js';
import { icona } from '../icone.js';
import { formattaData, mostraAvviso } from '../utils.js';

export const titolo = 'Backup ed esportazione';
export const sezione = 'altro';
export const indietro = '#/altro';


export async function disegna(contenitore) {
  const spese = await leggiTutti('spese');
  const allegati = await leggiTutti('allegati');
  const ultimo = await leggiImpostazione('ultimo-backup');
  const protetti = await navigator.storage?.persisted?.().catch(() => null);
  const pesoAllegati = allegati.reduce((t, a) => t + (a.dimensione || 0), 0);

  contenitore.innerHTML = `
    <section class="scheda">
      <h2>Backup</h2>
      <p>Ultimo backup: <strong>${ultimo ? formattaData(ultimo) : 'mai'}</strong></p>
      <p class="aiuto">${spese.length} movimenti · ${allegati.length} allegati (${formattaDimensione(pesoAllegati)})</p>
      ${protetti === false ? `<p class="aiuto">Il browser non garantisce di conservare i dati per sempre:
        fai il backup spesso${eDispositivoTouch() ? ' e usa l\'app dalla schermata Home' : ''}.</p>` : ''}
      <button type="button" class="pulsante pulsante-principale" data-azione="backup">
        ${icona('backup')} Salva backup completo
      </button>
      <button type="button" class="pulsante largo" data-azione="backup-leggero">
        Salva backup senza allegati (più leggero)
      </button>
      <p class="aiuto">Su iPhone: nel menu che si apre scegli <strong>Salva su File</strong>
        → <strong>iCloud Drive</strong>. Sul PC il file finisce in <em>Download</em>.</p>
    </section>

    <section class="scheda">
      <h2>Ripristina da backup</h2>
      <p class="aiuto">Serve anche per <strong>passare i dati dall'iPhone al PC</strong> (e viceversa):
        fai il backup su un dispositivo e ripristinalo sull'altro.</p>
      <button type="button" class="pulsante largo" data-azione="ripristina">
        ${icona('ripristina')} Scegli file di backup…
      </button>
      <input type="file" id="file-backup" accept="application/json,.json" hidden>
    </section>

    <section class="scheda">
      <h2>Esporta per Excel</h2>
      <p class="aiuto">File CSV con tutti i movimenti. Si apre con Excel o Numbers.
        Non contiene gli allegati e non si reimporta: per quello usa il backup.</p>
      <button type="button" class="pulsante largo" data-azione="csv">
        ${icona('tabella')} Esporta CSV
      </button>
    </section>

    <section class="scheda zona-pericolo">
      <h2>Cancella tutti i dati</h2>
      <p class="aiuto">Elimina spese, allegati, ricorrenze, categorie e codice di blocco
        da questo dispositivo. Fai prima un backup!</p>
      <button type="button" class="pulsante pulsante-pericolo largo" data-azione="cancella">
        Cancella tutto
      </button>
    </section>
  `;

  const inputFile = contenitore.querySelector('#file-backup');

  contenitore.onclick = async (evento) => {
    const pulsante = evento.target.closest('[data-azione]');
    if (!pulsante) return;
    const azione = pulsante.dataset.azione;

    try {
      pulsante.disabled = true;
      if (azione === 'backup' || azione === 'backup-leggero') {
        if (await creaBackup(azione === 'backup')) {
          mostraAvviso('Backup salvato');
          await disegna(contenitore); // aggiorna la data dell'ultimo backup
        }
      }
      if (azione === 'csv') await esportaCSV();
      if (azione === 'ripristina') inputFile.click();
      if (azione === 'cancella') await cancellaTutto();
    } catch (errore) {
      console.error(errore);
      informa('Operazione non riuscita', errore.message);
    } finally {
      pulsante.disabled = false;
    }
  };

  inputFile.addEventListener('change', async () => {
    const file = inputFile.files[0];
    inputFile.value = '';
    if (!file) return;
    try {
      const { backup, riepilogo } = await leggiFileBackup(file);
      const conferma = await chiediConferma({
        titolo: 'Sostituire i dati attuali?',
        testo: `Backup del ${new Date(riepilogo.data).toLocaleString('it-IT')}: `
          + `${riepilogo.spese} movimenti, ${riepilogo.allegati} allegati, ${riepilogo.ricorrenze} ricorrenze.\n`
          + (riepilogo.conAllegati ? '' : 'Questo backup è senza foto e PDF: restano solo quelli già presenti qui per gli stessi movimenti.\n')
          + 'Tutto quello che c\'è ora su questo dispositivo verrà sostituito. Il codice di blocco non cambia.',
        conferma: 'Sostituisci',
        pericolo: true,
      });
      if (!conferma) return;
      await ripristinaBackup(backup);
      mostraAvviso('Backup ripristinato');
      location.hash = '#/home';
      location.reload(); // si riparte da capo con i dati nuovi
    } catch (errore) {
      console.error(errore);
      informa('Ripristino non riuscito', errore.message);
    }
  });
}

/** Crea e consegna il backup. Restituisce true solo se il file c'è davvero. */
async function creaBackup(conAllegati) {
  const file = await preparaBackup(conAllegati);
  const grande = conAllegati && file.size > 80 * 1024 * 1024;

  // Sul telefono serve un tocco "fresco" per aprire il menu Condividi
  if (eDispositivoTouch() && !(await chiediConferma({
    titolo: 'Backup pronto',
    testo: `Il file pesa ${formattaDimensione(file.size)}. Tocca il pulsante e scegli "Salva su File", poi iCloud Drive.${
      grande ? '\nÈ molto grande: se non riesci a salvarlo, usa il backup senza allegati.' : ''}`,
    conferma: 'Salva il file',
  }))) return false;

  const esito = await consegnaFile(file);
  if (esito === 'annullato') return false;
  if (esito === 'scaricato' && eDispositivoTouch() && !(await chiediConferma({
    titolo: 'Hai trovato il file?',
    testo: `Controlla nell'app File, cartella Download, che ci sia "${file.name}".`,
    conferma: 'Sì, c\'è',
  }))) return false;
  await segnaBackupFatto();
  return true;
}

async function cancellaTutto() {
  const parola = await chiediTesto({
    titolo: 'Cancellare tutto?',
    testo: 'Tutti i dati di questo dispositivo verranno eliminati per sempre.',
    etichetta: 'Per confermare scrivi CANCELLA',
    conferma: 'Cancella tutto',
    pericolo: true,
  });
  if (parola !== 'CANCELLA') {
    mostraAvviso('Cancellazione annullata');
    return;
  }
  await sostituisciTutto({});
  location.hash = '#/home';
  location.reload(); // al riavvio vengono ricreate le categorie di partenza
}
