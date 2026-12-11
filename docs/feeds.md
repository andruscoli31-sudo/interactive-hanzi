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
- **Ordine**: per data (pubblicazione o salvataggio) decrescente, a parità per id. Doppioni uniti per URL canonico o chiave `yt-<id>`.
- **Dettaglio** (`#contenuto/<id>`): per un articolo/feed titolo, pinyin, estratto, avviso «non si può incorporare», «Apri sul sito» (nuova scheda,
  azione secondaria) e «Aggiungi alle bozze». Video YouTube e salvati con rotta aprono invece il lettore (`#leggi/…`).
  «‹ Feed» e il tasto Indietro tornano alla **stessa posizione di scorrimento** con le pagine già caricate.
- **Strumenti** («Fonti e link»): riquadro richiudibile con aggiunta fonte/link, aggiornamento, elenco fonti; si apre da solo al primo uso.
- **Colori dei segnaposto** (PROVVISORI, da decidere alla fine con il mockup): video → audio, musica → musica, notizie → approfondimento,
  blog → avvisi, testo/altro → fondo attivo. Tinte piatte, nessun gradiente.
- Test: `tests/feed-view.test.js`, `tests/feed-pinyin.test.js`; e2e `npm run e2e:board` (2/2/3 colonne a 390×844, 834×1112 e 1180×820,
  apertura e ritorno con scorrimento, video, caso non incorporabile, axe-core).

## Architettura

- **Funzione serverless** `supabase/functions/feed` (Supabase Edge Function, Deno). Il codice è in
  `supabase/functions/_shared/feed-core.js` (JavaScript puro, testato con Node); `feed/index.ts` è solo l'ingresso Deno.
- **Client**: `src/feed/api.js` (chiamata alla funzione, messaggi d'errore in italiano), `src/feed/store.js`
  (fonti, elementi, cache, deduplicazione), `src/feed/ui.js` (vista Feed). Configurazione in `src/config.js`.

## API della funzione

`GET <feedUrl>?url=<URL>&mode=feed|page&type=<categoria>` con `Authorization: Bearer <anon key>`.

- `mode=feed`: legge RSS 2.0, RDF/RSS 1.0, Atom → `{ feed: {title, language, ...}, items: [...] }` (max 50 elementi).
- `mode=page`: legge una pagina (link manuale) → titolo, estratto, lingua, categoria e, se presenti, feed scoperti (`<link rel="alternate">`).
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

## Verifica con feed reali

`NODE_USE_ENV_PROXY=1 npm run check-feeds` (il proxy serve solo in ambienti con proxy). Verificati il 2026-12-09:
BBC 中文 (38 elementi, zh-Hant) e DW 中文 (RDF, 50 elementi).

## Limiti noti

Dati locali (la sincronizzazione con Supabase arriva con le PARTI 7/10); gli estratti non sono ancora leggibili con parole selezionabili;
le fonti in cinese tradizionale sono segnalate (l'app legge solo il semplificato); il feed BBC «simp» restituisce tradizionale.
