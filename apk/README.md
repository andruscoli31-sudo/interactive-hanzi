# APK unica con due icone

Hanzi Studio e Interactive Hanzi nella stessa app Android (Capacitor), sotto gli stessi percorsi del sito: `https://localhost/hanzi-studio/` e `https://localhost/interactive-hanzi/`. Così condividono archivio, accesso e ponte.

- `prepara.mjs`: copia le due build in `www/` e aggiunge `nativo.js`.
- `nativo.js`: voce del telefono, salvataggio dei file con «Condividi», niente service worker.
- `android/app/src/main/java/.../MainActivity.java`: quale sezione aprire per ogni icona, «Condividi», rotte.
- `prova.mjs`: prova l’APK di debug su un Android collegato (il flusso di GitHub lo fa su un emulatore).
- `icone.mjs`: rigenera le icone.

Compilare: Node 24, Java 21, Android SDK 37, le due build già fatte, poi `LC_ALL=C.UTF-8 npm run apk` (i file dei tratti hanno nomi cinesi). Di solito lo fa il flusso «APK Android» su GitHub: vedi il punto 5 di `DA_FARE_ANDREA.md`.

Dipendenze: Capacitor e plugin ufficiali (MIT), `@capacitor-community/text-to-speech` (MIT).
