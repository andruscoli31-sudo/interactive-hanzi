# Sincronizzazione (PARTE 10)

Interactive Hanzi lavora sempre sul dispositivo (`ih.library`); con un account collegato lo stesso archivio viene
copiato nel database condiviso con Hanzi SRS. Codice: `src/sync/`, `src/auth/`.

## Accesso

Impostazioni › Account e sincronizzazione: email + password dello stesso account di Hanzi SRS (Supabase Auth, REST).
Nel frontend c'è solo la chiave **pubblica** (`anonKey` in `src/config.js`). La password non viene salvata, solo i
token (`ih.session`); il token si rinnova da solo. Senza chiave o senza accesso l'app lo dichiara e resta locale.

## Come sincronizza (`src/sync/engine.js`)

1. **Scarico** di tutte le tabelle (solo le righe cambiate dopo l'ultimo giro, con piccola sovrapposizione).
   Se lo scarico fallisce non si invia nulla.
2. **Fusione**: stessa riga = stesso `id`; altrimenti stessa _chiave naturale_ (come gli indici unici del
   database): parola = caratteri + lettura, contenuto = URL canonico (o id della sorgente), cartella = genitore + nome
   (senza maiuscole), salvataggio parola = parola, salvataggio frase = contenuto + segmento + istante + testo.
   Se la riga esiste già altrove si **adotta l'id remoto** e si riscrivono tutti i riferimenti locali (nessun doppione,
   per esempio con parole importate da Hanzi). Conflitti: **vince l'ultima modifica** (`updated_at`); la versione
   scartata resta nel registro conflitti (ultimi 50) delle Impostazioni.
3. **Invio** (upsert per `id`, a blocchi da 100) solo delle righe cambiate dall'ultimo giro. Tabelle in ordine di
   dipendenza (parole, contenuti, occorrenze, salvataggi, cartelle, collegamenti, bozze).
4. Eliminazioni: logiche (`deleted_at`), si propagano; i collegamenti cartella↔elemento si confrontano per insieme.

Il giro è idempotente. Parte da solo all'avvio, dopo una modifica (pausa di 4 s) e al ritorno della rete; «Sincronizza
ora» lo forza. Fuori dalla sincronizzazione: fonti e articoli del Feed (restano sul dispositivo) e lo stato di ripasso (resta in Hanzi SRS).

## Importa da Hanzi SRS (Tappa 1 del contratto, `docs/schema.md` §5)

`src/sync/hanzi-import.js` legge **solo in lettura** `user_data.payload` con il token dell'utente e copia: carte e voci
di dizionario → `lexical_items` (una sola parola per zh + lettura, `legacy_card_id` / `legacy_dict_id`, campi senza
colonna in `extra.hanzi`); voci senza lettura o significato → bozze (`legacy_id`). Le voci cancellate in Hanzi (`D.del`)
sono escluse. Idempotente. Hanzi non viene modificato.

## Cosa deve fare Hanzi SRS (Tappa 2: fatta in una PR aperta su `hanzi` (#2, branch `feature/tappa-2-lexical-items`), non ancora unita a `main`)

> Stato 2026-12-11: la PR fa leggere a Hanzi `lexical_items` e `drafts` in sola lettura (`ihImport`) e porta nelle Bozze le parole inviate (`extra.hanzi`), con chiave naturale caratteri + pinyin senza toni, senza doppioni. Hanzi non scrive nulla nel database condiviso, quindi `legacy_card_id` non viene riscritto. `schemaVersion` di Hanzi 12 → 13 (campi facoltativi, backup e test di migrazione). Il merge lo decide Andrea.

Per vedere nelle sue liste le parole salvate qui, Hanzi deve leggere `lexical_items` (non eliminate), collegare lo
stato di ripasso con `legacy_card_id` (o creare la carta e scrivere `legacy_card_id`), e può mostrare il contesto da
`occurrences` → `contents`. Collegamento di ritorno verso questa app: `https://<host>/#parola/<lexical_items.id>`
apre la scheda della parola con tutti i contesti e il pulsante «Riapri nel contenuto».
Regole per chi scrive: upsert per `id` con `on_conflict`, impostare `user_id`, non toccare `version`/`updated_at`
(li gestisce il trigger), eliminare solo con `deleted_at`.

## Bozze inviate a Hanzi (FASE 5)

Il motore non cambia: le bozze (`drafts`, con `extra.fields` e `extra.sent_at`) e le parole (`lexical_items.extra.hanzi`) viaggiano con le colonne già previste.
Un invio riempie solo i campi vuoti della parola; se la parola esiste già (stessa chiave caratteri + lettura, anche importata da Hanzi) non si duplica.

## Stato di ogni bozza e invio a Hanzi (2026-12-12)

«Invia a Hanzi» è **solo locale**: la parola arriva nel database (e quindi a Hanzi) con la sincronizzazione. Ogni bozza di parola mostra lo stato **Non inviata → Inviata · da sincronizzare → Sincronizzata con Hanzi**
(`draftStatus` in `src/library/send.js`: «sincronizzata» = bozza e parola scritte nel database con la versione attuale, secondo `ih.sync`). Dopo l'invio l'app prova subito a sincronizzare e dice com'è andata; se non riesce,
mostra il motivo in italiano (`src/sync/reasons.js`: accesso scaduto/RLS, rete, tabelle mancanti) e la bozza resta «da sincronizzare» (nulla si perde); «Sincronizza ora» riprova. Campi e righe condivise con Hanzi: `docs/hanzi-contract.md`.

## Verifiche

`tests/sync.engine.test.js` esegue il motore su Postgres vero (PGlite) con lo schema reale, la RLS e gli indici unici
(doppioni, rimappatura degli id, conflitti, eliminazioni, cartelle, errori, blocchi grandi); `tests/sync.rest.test.js`
e `tests/auth.test.js` con fetch simulato; `tests/hanzi-import.test.js`; `tests/e2e/sync.e2e.cjs` (accesso, importazione,
sincronizzazione, scheda parola, accessibilità). **Non provato contro il progetto Supabase reale** (host non raggiungibile da qui).
