# Navigazione e struttura (PARTE 3, rifatta nel major update – FASE 1)

Quattro **viste**: **Feed · Raccolte · Ricerca · Impostazioni** (stesso ordine ovunque). **Approfondimento non è una vista**:
non sta nella navigazione, compare solo come pannello quando si tocca una parola nella trascrizione del lettore.
La colonna Raccolte fissa non esiste più: Raccolte è una vista a sé. Riferimento visivo: `docs/mockups/mockup-schermate.html`
(struttura e comportamento vincolanti, colori e miniature indicativi). I punti di rottura sono in `src/layout.js` e nelle `@media`
di `src/styles/app.css` (un test li tiene allineati).

| Larghezza                                 | Navigazione                      | Contenuto                                     | Lettore                                                                                              |
| ----------------------------------------- | -------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| < 640 px (telefono)                       | **barra in basso**, quattro voci | una vista alla volta; cambio vista 300 ms     | player in alto (fisso), trascrizione sotto; la parola apre un **foglio dal basso** (≤ 40 % altezza)  |
| 640–1099 px (tablet, anche **verticale**) | stessa barra in basso            | una vista alla volta, più larga               | **trascrizione sotto il player**; la parola apre un cassetto a destra (360 px) che affianca il testo |
| ≥ 1100 px (tablet orizzontale e desktop)  | **rail a sinistra** (192 px)     | al centro la vista; la barra in basso non c'è | player a sinistra, **trascrizione a destra** (360 px); la parola apre una colonna a destra           |

Con la colonna della parola aperta (≥ 1100 px) il centro si restringe: player sopra e trascrizione sotto, finché la si chiude
(X, Escape).

## Barra in alto e safe area

In alto restano **solo il titolo (marchio) e il pulsante Pinyin** (più, quando servono, «Offline» e «Aggiorna l'app»). Nessun altro
comando fisso in alto: Impostazioni è nella barra/rail. La barra superiore è sotto la safe area: `padding-top` include
`--safe-top` (= `env(safe-area-inset-top)`, token in `tokens.css`); la barra in basso e i fogli dal basso sono sopra `--safe-bottom`.
`index.html` ha `viewport-fit=cover`. Playwright non ha safe area: l'e2e la simula impostando `--safe-top: 54px` / `--safe-bottom: 34px`
su `<html>` e controlla che nessun controllo raggiungibile sia sotto i 54 px, neanche dopo lo scorrimento.

## Barra e rail

Stesso elemento `nav.app-nav` con quattro `a.nav-item` (icona + etichetta, ≥ 44 px). Selezionata: `aria-current="page"` + grassetto +
indicatore (bordo alto nella barra, a sinistra nel rail), non solo il colore. Toccando **Feed** mentre si è già nel Feed si torna
all'elenco (chiude il lettore); da un'altra vista riporta al lettore se era aperto (la riproduzione non si ferma visitando altre viste).

## Ricerca

Due schede (`role="tablist"`): **YouTube** (video nuovi, da aprire nel lettore) e **Salvati** (contenuti, parole e frasi già salvati).
Da tastiera: Tab raggiunge la scheda attiva, frecce sinistra/destra (e su/giù) cambiano scheda con giro continuo, Home/Fine vanno ai capi
(`src/search/tabs.js`). Se la ricerca YouTube non è configurata (chiave pubblica mancante o funzione non pubblicata) la scheda lo dice in
un riquadro e disattiva il modulo; **Salvati funziona comunque**. Il dizionario resta nel pannello della parola.

## Indirizzo e cronologia

La vista è nell'indirizzo (`#feed`, `#raccolte`, `#ricerca`, `#impostazioni`; `#leggi/<id>` apre il lettore, `#parola/<id>` la scheda
di una parola in Raccolte): il tasto Indietro torna alla vista precedente e si può aprire una vista direttamente. Hash vuoto o
sconosciuto (compreso `#approfondimento`) → Feed. I comandi usano `history.pushState` (non `location.hash`: la navigazione verso il
frammento sposterebbe o azzererebbe il focus).

## Scorrimento per vista

Ogni vista ricorda la sua posizione di scorrimento: uscendo la si salva, rientrando si ripristina (su telefono/tablet scorre la pagina,
da 1100 px il pannello). Il lettore ha la sua posizione. `history.scrollRestoration = 'manual'`.

## Pulsante pinyin

Nella barra superiore, stesso punto in ogni vista e dimensione (test end-to-end). `aria-pressed` + spunta quando attivo.
Nasconde/mostra ogni elemento `.pinyin` (`html[data-pinyin="off"] .pinyin { display: none }`).
Stato nel dispositivo (`localStorage`, chiave `ih.pinyin`, default **visibile**); uno script in `<head>` lo applica prima del primo disegno.

## Accessibilità

- Link "Vai al contenuto" come primo elemento raggiungibile da tastiera.
- Ogni vista è un landmark con titolo; il titolo `h2` riceve il focus quando si cambia vista; il titolo della pagina cambia con la vista
  (WCAG 2.4.2); la voce corrente ha `aria-current="page"`.
- Pannello della parola: Escape o X lo chiudono e il focus torna alla parola; chiuso è fuori dall'ordine di tabulazione.
- Movimento ridotto: le animazioni diventano istantanee. Aree di tocco ≥ 44 px (verificato dall'e2e su tutte le viste).

## Arrivo da Hanzi SRS («Approfondisci»)

Hanzi SRS apre `https://andruscoli31-sudo.github.io/interactive-hanzi/?q=<parola>` in una nuova scheda e scrive nel
`localStorage` (stessa origine su GitHub Pages) la chiave `hanzi-bridge` = `{v:1, focus, ts}`. All'avvio `src/bridge.js`
prende la parola da `?q=` o, in mancanza, dalla chiave se ha meno di 10 minuti; accetta solo caratteri cinesi (1–12).
La chiave si toglie subito, `?q=` sparisce dall'indirizzo (`#approfondimento`), e la zona «Nessuna parola selezionata»
mostra la parola con pinyin e fino a 3 significati per lettura (CC-CEDICT, caricato su richiesta). Nessun dato personale
passa tra le due app: solo la parola. Testo con `textContent`, mai come HTML. Test: `tests/bridge.test.js`, `npm run e2e:bridge`.

## Come verificare

`npm test` (unitari: stato, hash, punti di rottura, safe area, schede, ricerca nei salvati) ·
`npm run e2e` (Playwright, Chromium: telefono 390×844, tablet 834×1112, tablet orizzontale 1180×820, desktop 1280×800).
I test e2e non girano nella CI di GitHub (richiedono i browser Playwright).
