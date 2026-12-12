# Fonti e feed (PARTE 6, ridisegnato nell'aggiornamento di design FASE 2)

## Bacheca a card (FASE 2)

Il Feed è una **bacheca a colonne** (stile Pinterest) che mescola contenuti nuovi (RSS, link, video cercati) e **salvati**
(contenuti con almeno un salvataggio attivo; nessuna entità nuova). Logica pura in `src/feed/view.js` (testata in `tests/feed-view.test.js`),
disegno in `src/feed/ui.js`, dettaglio in `src/feed/detail.js`, pinyin dei titoli in `src/feed/pinyin.js`.

- **Card**: miniatura (o segnaposto colorato per tipologia, con etichetta decorativa), titolo cinese (lang `zh-Hans`), pinyin (segue il
  pulsante «Pinyin», caricato in modo pigro), fonte · data, tipologia, badge «Salvato». Il titolo è il link: apre il contenuto DENTRO l'app.
- **Colonne**: 2 su telefono e tablet verticale, 3 da 1100 px (`columnsFor`); distribuzione nella colonna più corta, stabile quando si
  aggiungono pagine (le card già disegnate non si spostano).
- **Pagine**: 12 card per volta; scorrimento infinito (`IntersectionObserver`) con pulsante «Mostra altri (n)» come alternativa
  (tastiera, lettori di schermo, riduzione del movimento).
- **Filtri**: pillole per tipologia (con contatori), menu per fonte, pillola «Solo salvati». I filtri si sommano. Le fonti spente non compaiono.
- **Ordine**: in cima i contenuti **mai aperti**, per data (pubblicazione o salvataggio) decrescente, a parità per id; in coda quelli aperti il cui raffreddamento è scaduto (vedi «Rotazione»). Doppioni uniti per URL canonico o chiave `yt-<id>`.
- **Dettaglio** (`#contenuto/<id>`): per un articolo/feed titolo, pinyin, estratto, avviso «non si può incorporare», «Apri sul sito» (nuova scheda,
  azione secondaria) e «Aggiungi alle bozze». Video YouTube e salvati con rotta aprono invece il lettore (`#leggi/…`).
  «‹ Feed» e il tasto Indietro tornano alla **stessa posizione di scorrimento** con le pagine già caricate.
- **Strumenti** («Fonti e link»): riquadro richiudibile con aggiunta fonte/link, aggiornamento, elenco fonti; si apre da solo al primo uso.
- **Colori dei segnaposto** (PROVVISORI, da decidere alla fine con il mockup): video → audio, musica → musica, notizie → approfondimento,
  blog → avvisi, testo/altro → fondo attivo. Tinte piatte, nessun gradiente.
- Test: `tests/feed-view.test.js`, `tests/feed-pinyin.test.js`, `tests/feed-rotation.test.js`; e2e `npm run e2e:board` (2/2/3 colonne a 390×844, 834×1112 e 1180×820,
  apertura e ritorno con scorrimento, video, caso non incorporabile, axe-core).

## Rotazione: «Recenti» e raffreddamento (2026-12-12)

Il Feed non ripropone subito ciò che l'utente ha già aperto. Logica pura in `src/feed/rotation.js` (`rotateCards`, `openedKey`, `inCooldown`; nessun DOM, nessun orologio:
`now` lo passa il chiamante), stato in `src/feed/opened.js`, disegno in `src/feed/ui.js`.

- **«Visto» e «ultima apertura»**: archivio **locale** `ih.opened` (chiave → `first_opened_at`, `last_opened_at`, `count`). Scelto al posto dei campi dello schema perché `contents`/`saves`
  non hanno campi «aperto/visto» (aggiungerli sarebbe una migrazione sulle tabelle condivise con Hanzi SRS) e perché `metadata` degli elementi viene riscritto a ogni aggiornamento
  della fonte. Nessuna entità nuova, nessuna tabella toccata, nessuna sincronizzazione. Massimo 1000 contenuti (si dimenticano le aperture più vecchie). Incluso nel backup (Impostazioni › Dati).
- **Chiave del contenuto** (`openedKey`): video YouTube → `yt:<id>` (da qualunque indirizzo o dalla chiave del lettore); altrimenti l'indirizzo normalizzato (senza `#…`, senza barra finale, minuscolo);
  salvato senza indirizzo → chiave del lettore. Lo stesso contenuto in più fonti ha la stessa chiave: aprirlo da una fonte lo toglie dal Feed per tutte le copie.
- **Quando si segna**: all'ingresso in un contenuto (`#leggi/<id>` o `#contenuto/<id>`, da card, «Per te», Ricerca YouTube, indietro/avanti), una volta per ingresso. Il Feed si ridisegna al ritorno
  all'elenco (`syncOpened`), non mentre si esce. File locali e contenuti fuori dal Feed non entrano in «Recenti».
- **Feed principale**: mai aperti (pubblicazione, più recenti per primi) → poi gli aperti con raffreddamento **scaduto**, in coda, con l'apertura più lontana nel tempo per prima, con la scritta «Già aperto il …».
  Un contenuto aperto da meno di `cooldownDays` giorni non compare. «Per te» salta i contenuti in raffreddamento.
- **Recenti**: interruttore «Feed | Recenti (n)» sotto l'intestazione del Feed (`aria-pressed`, non solo colore). Elenca tutti gli aperti, **uno per contenuto**, ultima apertura per prima, con
  «Aperto il <data>, <ora>». Stessi filtri del Feed (tipologia, fonte, «Solo salvati») e stesse card; contatori e messaggi seguono la vista. Un contenuto tornato in coda resta anche in Recenti (è la cronologia).
  Tornando dal dettaglio si resta nella vista da cui si era partiti.
- **Raffreddamento**: **globale**, in Impostazioni › Contenuti (3, 7, **14** (predefinito), 30, 60, 90 giorni); `settings.content.cooldownDays`, nessun numero fisso nel codice della rotazione.
  Cambiarlo ha effetto subito. Il valore sta nel JSON `user_settings.settings` come le altre impostazioni (nessuna colonna nuova).
- **Aggiornamento dalla fonte**: un elemento già aperto che la fonte aggiorna (titolo, estratto, data) **resta aperto**; lo stato è separato dagli elementi. Se cambia l'indirizzo è un contenuto nuovo.
- **Duplicati**: il Feed continua a mostrare le copie non aperte di fonti diverse come prima (una card per fonte); «Recenti» ne mostra una.
- Test: `tests/feed-rotation.test.js` (date simulate: nuovi, aperti, scaduti, duplicati, archivio, backup); e2e `npm run e2e:rotation` (apri → torna al Feed → sparito dal Feed e in Recenti, filtri, scadenza, impostazione, axe).

## Aggiungere una fonte dal «+» (2026-12-11)

- Nell'intestazione del Feed, accanto a «Aggiorna», c'è il tasto «+» (`aria-label` «Aggiungi una fonte»). Apre il pannello «Nuova fonte RSS»: indirizzo, tipologia, «Anteprima»,
  poi «Aggiungi questa fonte». Il modulo è lo stesso di prima (un solo modulo, `#form-source`): «Aggiungi fonte RSS» in «Fonti e link» resta e apre lo stesso pannello.
- Su telefono (< 640 px) il pannello scorre dal basso sopra la barra di navigazione; da 640 px compare sopra il feed, nel flusso della pagina.
- Si chiude con «Annulla», con Esc (da qualsiasi punto del Feed) o quando la fonte è aggiunta; il focus torna al tasto che l'ha aperto (di norma il «+»). Logica in `src/feed/sheet.js`.
- Errori (messaggi in `src/feed/api.js`): `not_deployed` (404 del gateway → «non ancora pubblicata», voce A1 di «Dettagli da affinare»), `unauthorized` (401/403 → chiave non valida, voce A2),
  `not_configured`, `network`, `not_a_feed`. Ogni errore della richiesta lascia il pannello aperto e mostra «Riprova», che ripete l'anteprima. Gli errori di compilazione (indirizzo vuoto o
  senza `http(s)://`) non mostrano «Riprova».
- Gli indirizzi `http://` non sono bloccati dal modulo: se la funzione li rifiuta (`unsafe_url`: indirizzo privato, porta non ammessa) il messaggio aggiunge il motivo dato dalla funzione.

## Architettura

- **Funzione serverless** `supabase/functions/feed` (Supabase Edge Function, Deno). Il codice è in
  `supabase/functions/_shared/feed-core.js` (JavaScript puro, testato con Node); `feed/index.ts` è solo l'ingresso Deno.
- **Client**: `src/feed/api.js` (chiamata alla funzione, messaggi d'errore in italiano), `src/feed/store.js`
  (fonti, elementi, cache, deduplicazione), `src/feed/ui.js` (vista Feed). Configurazione in `src/config.js`.

## API della funzione

`GET <feedUrl>?url=<URL>&mode=feed|page&type=<categoria>` con `Authorization: Bearer <anon key>`.

- `mode=feed`: legge RSS 2.0, RDF/RSS 1.0, Atom → `{ feed: {title, language, ...}, items: [...] }` (max 50 elementi).
- `mode=page`: legge una pagina (link manuale) → titolo, estratto, lingua, categoria e, se presenti, feed scoperti (`<link rel="alternate">`).
- `mode=article`: testo dell'articolo da leggere nell'app → `{ kind:'article', title, site, language, article:{paragraphs, truncated}|null, reason? }`.
  Prende i paragrafi con caratteri cinesi di `<article>` (poi `<main>`, poi la pagina), senza menu, piè di pagina, barre laterali, moduli e script;
  al massimo 8000 caratteri e 80 paragrafi (`truncated` lo segnala). Se il sito vieta archivio o anteprime (`robots`/`googlebot`: `noarchive`,
  `nosnippet`, `none`, `max-snippet:0`) non si restituisce testo: `article:null, reason:'not_allowed'`; senza testo cinese `reason:'no_text'`.
  Stessa protezione SSRF, stessi limiti di dimensione e cache di `page`. **Va ripubblicata**: `supabase functions deploy feed`.
- Elemento normalizzato: `type, title, url, canonical_url, excerpt, language, published_at, media, metadata` (colonne di `contents`).
- Errori: `{ error: { code, message } }` con stato HTTP: `bad_request` 400, `unsafe_url` 400, `not_a_feed`/`unprocessable` 422,
  `fetch_failed`/`upstream_error` 502, `too_large` 502, `timeout` 504, `internal` 500.

## Sicurezza e limiti

- Protezione SSRF: solo http/https, niente indirizzi privati/locali/metadata; i reindirizzamenti sono seguiti a mano e ricontrollati.
  Non copre il DNS rebinding.
- Timeout 8 s, risposta max 2 MB, codifiche rilevate (inclusa GBK).
- CORS limitato a `ALLOWED_ORIGINS`.
- **Non si salvano testi completi**: solo titolo, link ed estratto (≤ 280 caratteri). Nessuna integrazione con YouTube.

## Cache

1. Funzione: memoria con TTL 5 minuti + `Cache-Control: max-age=300`.
2. Client: `ih.feed` in localStorage, TTL 15 minuti per fonte; con errore di rete restano gli elementi precedenti.
   «Aggiorna» forza il ricaricamento. Max 300 elementi, deduplicati per `canonical_url`.

## Categorie

`video, music, news, text, blog, other` (come `sources.category`/`contents.type`), dedotte da dominio, percorso e tipo di media;
modificabile alla fonte. Il feed generale si filtra per tipologia e fonte.

## Miniature (rettifica FASI 1–2)

Ogni card mostra un'immagine di anteprima, **sempre caricata dal sito di origine** (l'app non la scarica né la salva; `referrerpolicy=no-referrer`):

- **Video YouTube**: copertina pubblica dall'ID (`https://i.ytimg.com/vi/<id>/hqdefault.jpg`), nessuna chiave API.
- **Voci RSS/Atom**: la funzione `feed` sceglie l'immagine della voce (`media:thumbnail`, `media:content` image, `enclosure` image/*, poi la prima
  `<img>` significativa del testo) e la mette in `media.image`; per la musica con file audio l'immagine sta accanto all'audio (`{url,type,image}`).
- **Articoli, blog, link manuali senza immagine nel feed**: la funzione prende l'immagine dai metadati della pagina (`og:image`, `og:image:secure_url`,
  `twitter:image`, `<link rel="image_src">`, poi la prima immagine significativa dell'`<article>`: scartati logo, icone, avatar, pixel, SVG, GIF e immagini
  minuscole) e la restituisce in `mode=page` e `mode=article` (`image`). L'app la chiede **solo per le card che compaiono sullo schermo**, al massimo 3
  alla volta, e la ricorda sul dispositivo (`ih.thumbs`: 7 giorni; 1 giorno se la pagina non ne ha; al massimo 300 voci). La cache della funzione è quella di `page`.
- Nessuna immagine, API non collegata o immagine che non si carica: **segnaposto colorato** per tipologia, senza errori. Le proporzioni della miniatura sono fisse
  (`ratio--*`): il layout non salta quando l'immagine arriva.
- Test: `tests/feed-core.test.js` (scelta dell'immagine), `tests/feed-thumbs.test.js`, e2e `npm run e2e:thumbs`.

## Testo dell'articolo nel dettaglio (rettifica FASE 2)

Il dettaglio di un articolo, blog o link manuale (`#contenuto/<id>`) mostra il **testo cinese leggibile e interattivo** (`src/feed/article-view.js`):
frasi con parole toccabili e pinyin sopra (segue il pulsante «Pinyin», anche nascosto il testo resta selezionabile), pannello della parola del lettore
(pinyin con toni, significati CC-CEDICT, attribuzione CC BY-SA, «Aggiungi a Hanzi», «Aggiungi alle bozze»; foglio dal basso su telefono e tablet verticale,
colonna a destra da 1100 px), tastiera (un punto di tabulazione, frecce, Invio) e selezione di una o più frasi → pop-up «Invia alle bozze» e toast che
sparisce da solo (bozza `sentence` con frase, fonte e link tramite il contenuto collegato; la stessa frase non si duplica).

- Il testo si legge con `mode=article`; si ricorda sul dispositivo per 24 ore (al massimo 20 articoli, `ih.articles`) e non entra nello schema condiviso.
- Ripiego: se il sito non consente il testo, non c'è testo o la rete manca, si legge l'**estratto** del feed (stesse interazioni) con un messaggio chiaro,
  «Apri sul sito» e, per gli errori, «Riprova». Non si mostrano pagine intere.
- Il contenuto per la libreria ha chiave `web:<indirizzo>` (o la chiave del lettore se il contenuto era già salvato): nessuna entità nuova.
- Test: `tests/feed-article.test.js`, `tests/feed-core.test.js` (estrazione), e2e `npm run e2e:article`.

## Dettaglio con modello unico (FASE 3, rettifica)

Il dettaglio non ha un layout per tipologia: è un modello con parti **opzionali** (`src/content/model.js`, `buildModel`).

| Parte  | Quando c'è                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Media  | video YouTube incorporabile (lettore `#leggi/<id>`, con sottotitoli SRT/VTT dell'utente); audio (`<audio controls>`) solo se la fonte dà un file |
| Testo  | sottotitoli (a orari) · testo incollato di una canzone (senza orari) · testo dell'articolo (`mode=article`) · estratto del feed come ripiego     |
| Azioni | «Aggiungi alle bozze» e «Apri sul sito» (o «Apri su YouTube»)                                                                                    |

- Canzoni: nel dettaglio «Incolla il testo» (una riga per verso); il testo resta sul dispositivo (`ih.lyrics`, max 50 brani, **non** nello schema condiviso con Hanzi SRS).
  Senza testo né audio resta «Apri sul sito».
- Articoli, blog e link manuali come prima (testo estratto se il sito lo consente, altrimenti estratto + «Apri sul sito»).
- Rotta: gli elementi senza lettore usano `#contenuto/<id>`; i video YouTube e i contenuti salvati apribili restano su `#leggi/<id>` (il lettore è la parte Media + Testo a orari).
  In entrambi i casi «Indietro» riporta al Feed con lo stesso scorrimento e gli stessi filtri.
- Test: `tests/content-model.test.js`, e2e `npm run e2e:content`.

## Verifica con feed reali

`NODE_USE_ENV_PROXY=1 npm run check-feeds` (il proxy serve solo in ambienti con proxy). Verificati il 2026-12-09:
BBC 中文 (38 elementi, zh-Hant) e DW 中文 (RDF, 50 elementi).

## Limiti noti

Dati locali (la sincronizzazione con Supabase arriva con le PARTI 7/10); il testo degli articoli viene dalla pagina originale solo se il sito lo consente (vedi «Testo dell'articolo»); non provato su pagine reali della BBC 中文 (host non raggiungibile dalla sandbox di sviluppo);
le fonti in cinese tradizionale sono segnalate (l'app legge solo il semplificato); il feed BBC «simp» restituisce tradizionale.

## Pin: salvare una card in una cartella (2026-12-12)

Tre modi equivalenti per aprire il foglio «Salva in una cartella» (`src/feed/pin-sheet.js`):
pressione lunga sulla card (500 ms, tolleranza 10 px, `src/feed/longpress.js`; il tocco successivo non apre la card), pulsante cartella visibile su ogni card
(`aria-label` «Salva «titolo» in una cartella», alternativa per tastiera e lettore di schermo) e menu contestuale (tasto Menu, Maiusc+F10, tasto destro).
Il foglio elenca le cartelle con il numero di pin, segna «Già qui» dove il contenuto è presente, ha «+ Crea cartella»; Esc chiude (prima il modulo), il focus resta nel foglio
e torna sulla card. Esito annunciato in una regione `aria-live` e con toast; la card mostra «In n cartelle». Dettagli dei dati in `docs/library.md`.
