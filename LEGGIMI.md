# Gestione Spese

App personale per registrare le spese di casa, installabile su iPhone (PWA).
**Tutti i dati restano sul dispositivo**: nessun server, nessun cloud, nessun costo.

## Come aprire l'app sul PC

L'app va aperta tramite un piccolo "server locale" (non con doppio clic su
`index.html`, perché il browser blocca i file JavaScript divisi in moduli).

1. Apri PowerShell nella cartella del progetto.
2. Lancia:

   ```powershell
   python -m http.server 8020
   ```

3. Apri il browser all'indirizzo **http://localhost:8020**
4. Per spegnere il server: torna in PowerShell e premi `Ctrl + C`.

## Indirizzo dell'app

**https://loprestiarmando-a11y.github.io/gestione-spese/**

Su iPhone: aprilo in **Safari** → Condividi → **Aggiungi alla schermata Home**.
Online c'è solo il codice (repository pubblico): i dati restano sui tuoi dispositivi.

## Pubblicare una modifica

Dalla cartella del progetto, in PowerShell:

```powershell
git add -A
git commit -m "Descrizione della modifica"
git push
```

Dopo 1-2 minuti il sito è aggiornato. Alla prima apertura con internet l'app
scarica la nuova versione e mostra "Nuova versione pronta · Aggiorna". Se non tocchi
il messaggio, si aggiorna da sola alla riapertura successiva. Non c'è nessun numero
di versione da cambiare.

Se **aggiungi un file** (non se ne modifichi uno), scrivilo anche nell'elenco
`FILE_ESSENZIALI` in `sw.js`, altrimenti l'app non funzionerà senza internet.

Sul PC, a `localhost`, vedi sempre subito le tue modifiche.

## Cosa sa fare

| Funzione | Dove |
|---|---|
| Inserire, modificare, duplicare, eliminare spese | ＋ e tocco su una spesa |
| Entrate (stipendio, bonus…) e investimenti (es. PAC 200 €/mese) | ＋ → linguette Spesa / Entrata / Investimento |
| Bilancio del mese: entrate − spese − investito = rimasto | Home e Riepiloghi |
| Confronti dello stipendio tra mesi e anni | Riepiloghi → Anno / Andamento |
| Budget mensile: quanto resta tolte le scadenze già note, e quanto al giorno | Altro → Budget mensile (si vede nella Home) |
| Previsione di fine mese, dalle tue spese abituali più le scadenze note | Home |
| Ripetere con due tocchi i movimenti che inserisci spesso | Home, sotto il riquadro verde |
| Categorie fuori dal solito (confronto con la media dei 3 mesi prima) | Riepiloghi → Mese |
| Confronto con l'estratto conto (CSV, Excel, PDF): cosa coincide e cosa manca; investimenti periodici resi ricorrenti | Altro → Controlla con la banca |
| Tema chiaro, scuro o automatico | Altro → Aspetto |
| Scorciatoie da tastiera sul PC: `N` nuova spesa, `/` cerca | Ovunque |
| Allegare foto o PDF, e farne leggere i dati | ＋ → "Scontrino o documento" → "✨ Leggi i dati" |
| Storico con ricerca e filtri | Storico |
| Totali, grafici e confronti (mese, anno, andamento) | Riepiloghi |
| Spese ricorrenti (automatiche o promemoria) | Altro → Ricorrenze e scadenze (apri una voce per modificarla o duplicarla), oppure apri un movimento → Rendi ricorrente |
| Avvisi nel Calendario dell'iPhone (file .ics) | Altro → Ricorrenze e scadenze → Esporta nel Calendario |
| Categorie e sottocategorie modificabili (nome, icona, colore) | Altro → Categorie |
| Backup JSON, ripristino, CSV per Excel | Altro → Backup |
| Codice di blocco (PIN) | Altro → Codice di blocco |

## Struttura dei file

| File / cartella | A cosa serve |
|---|---|
| `index.html` | L'unica pagina dell'app |
| `manifest.webmanifest` | Nome e icone per l'installazione su iPhone |
| `sw.js` | Service worker: fa funzionare l'app offline |
| `css/style.css` | Aspetto grafico (prima il telefono, poi il PC; tema chiaro/scuro) |
| `icons/` | Icone dell'app |
| `lib/` | Librerie esterne, **da non modificare**: pdf.js (lettura PDF), Tesseract.js (OCR), carattere dei titoli |
| `js/app.js` | Avvio, sblocco, spese automatiche, navigazione tra le schermate |
| `js/tema.js` | Tema chiaro/scuro |
| `js/icone.js` | Le icone di pulsanti e menu |
| `js/db.js` | Il database (IndexedDB): tutte le letture e i salvataggi |
| `js/dati-iniziali.js` | Categorie di partenza e metodi di pagamento |
| `js/utils.js` | Funzioni comuni: importi, date, messaggi |
| `js/componenti.js` | Pezzi di interfaccia riusati (riga spesa, finestra) |
| `js/schermate/` | Un file per ogni schermata |
| `js/servizi/` | La "logica": allegati, backup, blocco, ricorrenze, calendario, grafici, lettura |
| `js/servizi/estratto-conto.js` | Legge il file della banca e lo confronta. **Qui aggiungi i nomi delle colonne** della tua banca (`COLONNE`) |
| `js/servizi/bozza.js` | Ritrova il movimento lasciato a metà |
| `js/servizi/budget.js` | Budget, soldi già impegnati, previsione di fine mese, movimenti frequenti, scostamenti |
| `test/` | Prove automatiche dei calcoli: `node --test test/calcoli.test.js` (facoltative, serve Node.js) |
| `js/servizi/analisi-testo.js` | Le regole che trovano importo, data, fornitore nei documenti. **Qui aggiungi i tuoi fornitori** (elenco `FORNITORI_NOTI`) |

## Dove sono i dati

Nel database del browser (IndexedDB), **solo su quel dispositivo**.
Ogni browser ha il suo: le spese del PC non si vedono sull'iPhone e viceversa.
Per passarle: Backup su un dispositivo → Ripristina sull'altro.

- Gli importi sono salvati in centesimi (12,50 € → 1250).
- Le foto vengono ridotte (lato max 1600 px, JPEG) prima di salvarle.
- Il PIN non è salvato: solo una sua impronta (PBKDF2).

## Librerie usate (gratuite, open source)

- [pdf.js](https://mozilla.github.io/pdf.js/) 3.11.174 – Mozilla, licenza Apache 2.0
- [Tesseract.js](https://tesseract.projectnaptha.com/) 5.1.1 + lingua italiana – licenza Apache 2.0
- [Lucide](https://lucide.dev/) – icone, licenza ISC
- [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) – carattere dei titoli, licenza OFL 1.1

## Stato delle tappe

- [x] Tappa 1 – Scheletro e navigazione
- [x] Tappa 2 – Categorie + nuova spesa
- [x] Tappa 3 – Storico completo (ricerca, filtri, duplica, allegati)
- [x] Tappa 4 – Backup ed esportazione
- [x] Tappa 5 – Online e installazione su iPhone
- [x] Tappa 6 – Codice di blocco
- [x] Tappa 7 – Ricorrenti, scadenze e calendario
- [x] Tappa 8 – Riepiloghi e confronti
- [x] Tappa 9 – Lettura dei PDF
- [x] Tappa 10 – OCR degli scontrini
- [x] Tappa 11 – Nuovo aspetto, budget e previsioni
