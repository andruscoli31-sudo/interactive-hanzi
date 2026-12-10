# Navigazione e struttura (PARTE 3)

Tre aree: **Raccolte** (sinistra), **Feed** (centro), **Approfondimento** (destra). Il layout dipende dalla
larghezza; i punti di rottura sono in `src/layout.js` e nelle `@media` di `src/styles/app.css` (un test li tiene allineati).

| Larghezza                                  | Modo              | Comportamento                                                                                                         |
| ------------------------------------------ | ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| < 640 px (telefono)                        | schermate         | una sola area visibile; barra in basso con Raccolte · Feed · Approfondimento; cambio vista 300 ms                     |
| 640–1099 px (tablet)                       | pannelli laterali | il Feed resta; Raccolte esce da sinistra e Approfondimento da destra (360 px, 400 ms) con velo; stessa barra in basso |
| ≥ 1100 px (desktop, tablet in orizzontale) | tre colonne       | 280 px · flessibile · 360 px, affiancate; barra in basso nascosta                                                     |

**Decisione da confermare:** il brief dice sia "tre aree su tablet" sia "pannelli che si aprono dal lato su tablet".
Ho scelto pannelli laterali fino a 1099 px: su un tablet in verticale (834 px) tre colonne lascerebbero al Feed
circa 190 px. In orizzontale (≥ 1100 px) le tre colonne ci stanno.

## Indirizzo e cronologia

L'area è nell'indirizzo (`#raccolte`, `#feed`, `#approfondimento`): il tasto Indietro del browser/telefono torna
all'area precedente e si può aprire un'area direttamente. Hash vuoto o sconosciuto → Feed.
I comandi usano `history.pushState` (non `location.hash`: la navigazione verso il frammento sposterebbe o
azzererebbe il focus).

## Pulsante pinyin

Nella barra superiore, stesso punto in ogni schermata e dimensione (test end-to-end). `aria-pressed` + spunta quando attivo.
Nasconde/mostra ogni elemento `.pinyin` (`html[data-pinyin="off"] .pinyin { display: none }`).
Stato nel dispositivo (`localStorage`, chiave `ih.pinyin`, default **visibile**); uno script in `<head>`
lo applica prima del primo disegno, quindi non c'è il lampo del pinyin. Se lo storage non è disponibile,
resta in memoria senza errori. **Non ancora nel database:** il salvataggio in `user_settings` arriva con la PARTE 8.

## Accessibilità

- Link "Vai al contenuto" come primo elemento raggiungibile da tastiera.
- Ogni area è un landmark con titolo (`aside` / `main` / `aside`); il titolo `h2` riceve il focus quando si cambia
  area; il titolo della pagina cambia con l'area (WCAG 2.4.2); la voce corrente ha `aria-current="page"` e, oltre
  al colore, barra e grassetto.
- Pannelli laterali: non modali; Escape, velo o pulsante "Chiudi" li chiudono; il focus torna alla voce che li aveva
  aperti. Chiusi, sono invisibili ai lettori di schermo e fuori dall'ordine di tabulazione (`visibility`).
- Movimento ridotto: le transizioni dei pannelli diventano istantanee.
- Aree di tocco ≥ 44 px (verificato da test).

## Schermate vuote (messaggi in italiano, nessun contenuto reale)

Raccolte: "Nessuna raccolta" · Feed: "Il feed è vuoto" · Approfondimento: "Nessuna parola selezionata", con
l'esempio 你好 nǐ hǎo (segnaposto didattico che permette di vedere il pulsante pinyin in azione).

## Arrivo da Hanzi SRS («Approfondisci»)

Hanzi SRS apre `https://andruscoli31-sudo.github.io/interactive-hanzi/?q=<parola>` in una nuova scheda e scrive nel
`localStorage` (stessa origine su GitHub Pages) la chiave `hanzi-bridge` = `{v:1, focus, ts}`. All'avvio `src/bridge.js`
prende la parola da `?q=` o, in mancanza, dalla chiave se ha meno di 10 minuti; accetta solo caratteri cinesi (1–12).
La chiave si toglie subito, `?q=` sparisce dall'indirizzo (`#approfondimento`), e la zona «Nessuna parola selezionata»
mostra la parola con pinyin e fino a 3 significati per lettura (CC-CEDICT, caricato su richiesta). Nessun dato personale
passa tra le due app: solo la parola. Testo con `textContent`, mai come HTML. Test: `tests/bridge.test.js`, `npm run e2e:bridge`.

## Come verificare

`npm test` (unitari: stato, hash, persistenza, punti di rottura, struttura HTML) ·
`npm run e2e` (Playwright, Chromium: telefono 390×844, tablet 834×1112, desktop 1280×800; serve i file senza server).
I test e2e non girano nella CI di GitHub (richiedono i browser Playwright).
