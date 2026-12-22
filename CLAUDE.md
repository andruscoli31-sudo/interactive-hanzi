# Interactive Hanzi 2: istruzioni di lavoro

App (PWA, telefono e tablet prima di tutto) che porta il cinese vero a uno studente italiano e manda ciò che incontra a Hanzi Studio. Interfaccia in italiano, caratteri semplificati, pinyin sempre attivabile.

Da leggere prima: `STATO.md` (dove siamo), `DECISIONI.md` (perché), `docs/ponte.md` (contratto con Studio).

## Regole che non si negoziano

1. Interactive non modifica mai lemmi o stati di ripasso di Studio: scrive solo arrivi, giornate e vetrina. Guardare o ascoltare non è un ripasso.
2. `src/ponte/` e `supabase/hanzi-comune.sql` sono identici nei due repository. Si cambiano insieme, con l'esempio di prova.
3. Nessuna chiave segreta nel codice: solo quella pubblica (`sb_publishable_…`). Il repository è pubblico.
4. Solo feed, API, incorporamenti ufficiali o testo incollato dall'utente. Niente scraping, niente testi protetti nel repository. Fonti e licenze in `docs/fonti.md`.
5. La voce sintetica si dichiara sempre tale; i testi scritti con AI anche.
6. Non si cancellano dati dell'utente, branch `archivio/*` o tabelle. Una modifica allo schema Dexie (`src/dati/db.ts`) è una versione nuova con migrazione provata.
7. Ogni impostazione ha un effetto reale. Lo stato di una parola non dipende solo dal colore.

## Com'è fatta

React, Vite, TypeScript, Dexie. `src/core` logica pura, `src/dati` archivio e catalogo, `src/ponte` contratto e sincronizzazione, `src/audio` player, voce e suoni, `src/app` servizi e telaio, `src/componenti`, `src/pagine`, `src/stile`. Dizionario e segmentazione girano in un worker. I contenuti li raccoglie `scripts/catalogo.mjs` da GitHub Actions.

Stile: `src/stile/colori.css` (cinque temi, giorno e sera, contrasti provati). Non è l'aspetto di Studio: è la casa del tè, con porta della luna e insegne verticali. Niente nero e lime.

## Prima di ogni commit

`npm run verifica`, e prima di una pull request anche `npm run format:check`, `npm run build`, `npm run test:e2e`. Commit in italiano, `tipo: descrizione`. Con le prove verdi si fa squash merge su `main`, che pubblica da solo.
