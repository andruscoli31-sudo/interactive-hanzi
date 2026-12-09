# Fonti e feed (PARTE 6)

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

Dati locali (la sincronizzazione con Supabase arriva con le PARTI 7/10); gli elementi aprono il link originale;
le fonti in cinese tradizionale sono segnalate (l'app legge solo il semplificato); il feed BBC «simp» restituisce tradizionale.
