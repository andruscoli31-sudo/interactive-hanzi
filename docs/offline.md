# Uso offline (PARTE 11)

Codice: `sw.js` (service worker), `src/offline/offline.js` (stato e comandi), `scripts/build-precache.mjs`
(elenco dei file con versione), sezione «Uso offline» nelle Impostazioni, etichetta «Offline» nella barra in alto.

## Cosa funziona senza rete

Lettore con audio/video del dispositivo, dizionario CC-CEDICT, segmentazione e pinyin, parole e frasi salvate, cartelle,
bozze, impostazioni, elementi del Feed già scaricati e consigli «Per te». Servono la rete: aggiornare i siti del Feed,
aggiungere fonti o link, YouTube, accesso e sincronizzazione (che riparte da sola al ritorno della rete; offline mostra
«la sincronizzazione riprende quando torna la rete»). Tutto ciò che si salva offline resta sul dispositivo e viene inviato dopo.

## Come funziona

- **Installazione**: il service worker legge `precache-manifest.json` (generato al deploy con `npm run precache`, non
  committato) e salva i file base dell'app (~1 MB).
- **Dizionario, librerie e caratteri** (~17 MB) si salvano man mano che servono, oppure tutti insieme con
  Impostazioni › Uso offline › «Prepara per l'uso offline» (barra di avanzamento; errori in chiaro).
- **Pagine e file**: prima la cache, poi la rete; la pagina si apre sempre. Richieste a intervalli (spostarsi nell'audio)
  funzionano anche dalla cache.
- **Aggiornamenti**: la versione è l'impronta di tutti i file. Un nuovo service worker aspetta; compare «Aggiorna l'app»
  e solo al tocco l'app si ricarica con la nuova versione (mai a metà di una lettura). Le vecchie cache si cancellano.
- **Privacy**: il worker non intercetta né salva mai richieste ad altri siti (database, funzione feed, YouTube) né
  richieste diverse da GET.
- **App Android**: i file sono già nel pacchetto, nessun service worker; resta l'indicatore di rete.
- «Libera lo spazio» svuota la cache; si ripopola con l'uso.

## Verifiche

`tests/offline.test.js` (service worker in ambiente simulato: installazione, cache, richieste a intervalli, altri siti
ignorati, preparazione, errori, aggiornamento), `tests/offline-client.test.js`, `tests/e2e/offline.e2e.cjs` con un
**vero service worker** su server locale: installazione, download completo, app riaperta senza rete, parola toccata con
dizionario offline, svuotamento. Non provato: iOS Safari e telefoni reali (PARTE 13).
