# Lettore multimediale (PARTE 4)

Il lettore è una vista dell'area **Feed**: indirizzo `#leggi/<id>`. Contenuti di prova: `#leggi/demo`
(audio sintetico `demo/lezione.wav` + `demo/lezione.srt`, 7 frasi bilingui) e `#leggi/demo-esterno`
(simula un video non incorporabile). Dal Feed si può anche aprire un file audio/video del dispositivo
insieme a un SRT o VTT (restano sul dispositivo; l'indirizzo `#leggi/locale-…` vale solo nella sessione).

## Layout

| Schermo                   | Disposizione                                                                                                                                                                                                                                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telefono < 640            | Player (se c'è) in alto, trascrizione sotto. Pannello parola = foglio dal basso ≤ 40% dell'altezza, sopra la barra.                                                                                                                                                               |
| Tablet verticale 640–1099 | Come il telefono: player sopra, trascrizione sotto a tutta larghezza; pannello parola = foglio dal basso sopra la barra (non sposta il player).                                                                                                                                   |
| Da 1100 px (rail)         | Player al centro, trascrizione a destra (colonna `--size-side`, 360 px: nel prompt «~340 px», il token esistente è 360). Il pannello della parola **copre la colonna della trascrizione** senza spostare player né layout; `Esc`/X lo chiude. Senza media il testo sta al centro. |

## Moduli (logica pura, testata senza DOM)

- `src/media/subtitles.js` – SRT/VTT (BOM, CRLF, virgola o punto, ore opzionali, NOTE/STYLE, tag, righe bilingui → `translation`).
- `src/media/sync.js` – frase attiva (ricerca binaria), stato passata/attiva/futura.
- `src/media/loop.js` – ripeti frase; ripeti segmento A–B in tre passi (inizio → fine → stop).
- `src/media/modes.js` – modalità e preferenze (`ih.reader` nel dispositivo).
- `src/media/adapters.js` – audio/video HTML, YouTube (API IFrame ufficiale, `youtube-nocookie`), collegamento esterno.
- `src/reader/session.js` – collega adattatore, cue e ripetizione; `src/reader/roving.js` – tastiera.
- `src/lexicon/*`, `src/dict/*` – segmentazione, pinyin e dizionario (PARTE 5, vedi `docs/lexicon.md`).
- `src/library/repo.js` – salvataggio locale (`ih.library`), stessi campi delle tabelle del database.
- DOM: `src/reader/reader.js`, `src/reader/lexpanel.js`, `src/styles/reader.css`.

## Modalità di lettura

Immersione (solo cinese) · Supporto (cinese + pinyin) · **Completa** (cinese + pinyin + traduzione, predefinita) ·
Personalizzata (cinese, pinyin, traduzione indipendenti; almeno un livello resta sempre acceso).
Pinyin **sopra i caratteri** oppure **solo al tocco** (appare con passaggio, focus o selezione; lo spazio resta
riservato, il testo non salta). Dimensione piccola/media/grande. Il pulsante Pinyin della barra nasconde il
pinyin in ogni modalità.

## Frase attiva, ascoltata, successiva (non solo colore)

- futura: bordo sinistro **tratteggiato**;
- ascoltata: bordo **pieno** + **spunta** accanto all'orario;
- attiva: **barra spessa** + **triangolo** + fondo rialzato + `aria-current="true"`.
  Il testo segue la frase attiva; se l'utente scorre, il seguire si sospende e compare «Torna alla frase attuale».

## Pannello lessicale

Selezionare una parola non chiama mai l'adattatore: la riproduzione continua. Mostra parola, pinyin, significato
(inglese, da CC-CEDICT; o «non disponibile»), frase con traduzione, fonte e orario, «Vai al punto», «Aggiungi a Hanzi». Salvataggio:
nuova parola, nuovo contesto per parola già presente, oppure duplicato segnalato senza crearlo. Su telefono e
tablet il focus passa al pannello e `Esc`/X lo riporta alla parola; su desktop il focus resta sulla trascrizione.

## Articoli (testo senza media)

Gli articoli del Feed usano lo stesso pannello lessicale (`createLexPanel`) e le stesse classi delle parole (`.word`, `.word-py`, `.word-zh`), ma
senza media né tempi: le frasi sono «cue» con `start:null` (vedi `docs/feeds.md`). Nel pannello «Vai al punto» non compare e le altre frasi si
raggiungono scorrendo il testo.

## Incorporamento non consentito

Se YouTube rifiuta l'incorporamento (errori 101/150) o l'API non si carica, compare una scheda con il
collegamento al sito originale (`rel="noopener noreferrer"`). La trascrizione, il pannello e il salvataggio
restano; «Vai al punto» apre l'originale al secondo giusto. Non c'è trascrizione automatica né estrazione dalle piattaforme:
i sottotitoli li porta l'utente (SRT/VTT).

## Tastiera

Un solo punto di tabulazione nella trascrizione; frecce, Home/End, PageUp/PageDown per spostarsi tra orari e
parole; Invio apre la parola; Esc chiude il pannello. Nessuna scorciatoia a tasto singolo.

## Verifiche

`npm test` (logica) · `npm run e2e` (Chromium: sincronizzazione con l'audio di prova, quattro modalità,
pannello senza interruzioni, salvataggio/duplicato, ripetizioni, velocità, importazione, scheda esterna,
tre dimensioni di schermo) · scansione **axe-core** WCAG 2.2 AA in tema scuro e chiaro, telefono e desktop, anche con
pannello aperto. Axe è un controllo automatico: **non** sostituisce prove con lettori di schermo e dispositivi reali (PARTE 13).

## Trascrizione elastica e modello unico (FASI 3–4, rettifica)

Un solo componente, `src/transcript/transcript.js`, disegna la trascrizione di video, canzoni e articoli a partire da un elenco di **segmenti**
`{id, text, start|null, end, translation, paragraph}` (`src/content/model.js`, `buildModel`):

- **Con orari** (sottotitoli SRT/VTT): righe `li.cue` con orario toccabile (porta lì la riproduzione), riga attiva con bordo spesso + segno + `aria-current`
  (non solo colore), scorrimento automatico che si ferma se si scorre a mano («Torna alla frase attuale»).
- **Senza orari** (testo incollato di una canzone, articolo, estratto): testo statico selezionabile, nessuna riga attiva, nessuna riproduzione per riga;
  un eventuale audio è un controllo separato che non sincronizza le righe.
- In entrambi i casi: parole `span.word[role=button]` con pinyin (pulsante globale), un solo punto di tabulazione con frecce, pannello della parola
  (`onWord`), selezione di una o più righe → pop-up «Invia alle bozze» + toast (la bozza `sentence` ha frase, fonte e indirizzo; orari, pinyin e
  traduzioni non vengono copiati).
- Il lettore (`reader.js`) e l'articolo (`article-view.js`) usano lo stesso componente. Il lettore aggiunge le azioni «Apri su YouTube / sul sito» e «Aggiungi alle bozze».
- Test: `tests/content-model.test.js` (modello, riga attiva, tocco con/senza orario, selezione → bozza, parola salvata una volta), e2e `npm run e2e:content`.
