# App Android (APK)

L'APK impacchetta la stessa app web (nessun codice duplicato) con **Capacitor 7**. Si apre da `https://localhost`
dentro la WebView di Android: dizionario, segmentazione e dati restano sul telefono.

## Installare l'APK di debug

1. Copia `dist-apk/interactive-hanzi-debug.apk` sul telefono (o scaricalo dall'artefatto della CI).
2. Aprilo dal telefono e consenti «Installa app sconosciute» per quell'app di file/browser.
3. È firmato con la chiave di **debug**: va bene per uso personale; non è pubblicabile sul Play Store (serve una chiave di release).

## Ricostruirlo

```
export ANDROID_HOME=$HOME/android-sdk   # SDK con platforms;android-35 e build-tools;35.0.0
npm ci && npm run apk                    # → dist-apk/interactive-hanzi-debug.apk
```

Richiede JDK 21 e l'accettazione delle licenze dell'SDK Android (`sdkmanager --licenses`).
`npm run www` prepara solo la cartella `www/`; `npx cap sync android` la copia nel progetto in `android/`.

## Differenze rispetto al browser

- Nessun service worker (i file sono nel pacchetto); la cache offline dei contenuti arriva con la PARTE 11.
- I collegamenti esterni si aprono nel browser di sistema (`src/platform.js`).
- L'esportazione del backup scrive il file nella cache dell'app e apre il pannello di condivisione (il download da blob non esiste nella WebView).
- La funzione feed e il database richiedono rete; il resto funziona senza.

## Limiti verificati e non

Verificato: compilazione, firma (schema v2), file inclusi (dizionario, WebAssembly di jieba, font, pagine) e tutta la logica
con test automatici in Chromium. **Non verificato su un telefono reale**: avvio nella WebView, riproduzione audio/YouTube,
condivisione del backup e apertura dei link esterni (nessun emulatore Android in questo ambiente): vanno provati.
