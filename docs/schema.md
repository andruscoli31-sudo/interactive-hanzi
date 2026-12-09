# Schema condiviso Interactive Hanzi / Hanzi SRS

Fonte di verità: `supabase/migrations/*.sql` (applicate in ordine). Questo documento le descrive.
Testato in `tests/schema.test.js` su Postgres 17 (PGlite) con stub dei ruoli Supabase.

## 1. Convenzioni comuni

Ogni tabella con riga stabile ha: `id uuid` (PK, `gen_random_uuid()`, mai riutilizzato),
`user_id` (proprietario, FK `auth.users`), `created_at`, `updated_at`, `version` (parte da 1),
`deleted_at` (cancellazione logica). `created_at`, `id` e `user_id` sono immutabili (trigger `touch_row`).

Le tabelle di join (`collection_contents`, `collection_lexical_items`) hanno `added_at` e `position`
e vengono eliminate fisicamente.

**Integrità tra utenti:** ogni tabella ha `unique (id, user_id)` e i figli usano FK composite
`(parent_id, user_id)`: un utente non può mai collegare dati a righe altrui.

## 2. Entità

| Tabella                                           | Entità           | Note                                                                                                                                                   |
| ------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sources`                                         | Fonte            | `kind`: rss, manual, youtube.                                                                                                                          |
| `contents`                                        | **Content**      | `type`: video, music, news, text, blog, other. `media` (jsonb: provider, embed, `embeddable`), `metadata`. Solo estratto, mai testo completo protetto. |
| `transcripts` / `transcript_segments`             | Trascrizione     | Segmenti ordinati (`position`), `start_ms`/`end_ms`. Formati srt, vtt, text.                                                                           |
| `lexical_items`                                   | **Lexical item** | `characters`, `pinyin` (con toni), `pinyin_key` (numerico, es. `hang2`), `meaning`, `notes`.                                                           |
| `occurrences`                                     | **Occurrence**   | Lega parola ↔ contenuto: `sentence`, `timestamp_ms`, `segment_id`, `context`.                                                                          |
| `collections`                                     | Raccolta         | Cartelle annidabili (`parent_id`).                                                                                                                     |
| `collection_contents`, `collection_lexical_items` | Join             | Molti-a-molti con contenuti e con parole.                                                                                                              |
| `saves`                                           | Salvataggio      | `kind`: word, sentence; collegato a parola, occorrenza, contenuto.                                                                                     |
| `drafts`                                          | Bozza            | `kind`: word, sentence, note; riordinabili via `position`.                                                                                             |
| `user_settings`                                   | Impostazioni     | PK `user_id`; `settings` jsonb + `schema_version`.                                                                                                     |

**Relazioni molti-a-molti:** parole ↔ contenuti tramite `occurrences`; raccolte ↔ contenuti e
raccolte ↔ parole tramite le tabelle di join.

## 3. Conflitti, aggiornamenti, deduplicazione

**Aggiornamenti.** `updated_at` e `version` sono gestiti dal database a ogni UPDATE.
Il client non li imposta.

**Conflitti.** Online: concorrenza ottimistica, `update ... where id = $1 and version = $n`;
se interessa 0 righe, il client rilegge e riprova. Offline (PARTE 11): l'ultima modifica
vince (confronto `updated_at`), con log dei conflitti scartati.

**Cancellazione.** Logica (`deleted_at`) per permettere alla sync di propagarla; gli indici di
unicità ignorano le righe cancellate, quindi un elemento si può ricreare.
Cancellare un contenuto elimina le sue occorrenze, non le parole né i salvataggi
(il riferimento `content_id` diventa null).

**Deduplicazione** (indici unici parziali, righe non cancellate):

| Entità             | Chiave                                                                       |
| ------------------ | ---------------------------------------------------------------------------- |
| Fonte              | `(user_id, url)`                                                             |
| Contenuto          | `(user_id, canonical_url)`                                                   |
| Lexical item       | `(user_id, characters, pinyin_key)` – 行 háng e 行 xíng sono parole distinte |
| Occurrence         | `(user_id, lexical_item_id, content_id, segment_id, timestamp_ms)`           |
| Raccolta           | `(user_id, parent_id, lower(name))`                                          |
| Salvataggio parola | `(user_id, lexical_item_id)` → "Add to Hanzi" idempotente                    |
| Segmento           | `(transcript_id, position)`                                                  |

L'app normalizza `pinyin_key` (minuscolo, toni numerici, spazi singoli) e `canonical_url`
(senza tracking, schema+host in minuscolo) **prima** dell'inserimento; il database non lo fa.

## 4. Sicurezza (RLS)

RLS attiva e **forzata** su tutte le tabelle. Una policy `<tabella>_owner` per
`authenticated`: `user_id = auth.uid()` in lettura e scrittura. `anon` non ha alcun permesso.
Le chiavi `service_role` restano solo nelle funzioni serverless e non compaiono mai nel frontend.

## 5. Contratto con Hanzi SRS

### Situazione di partenza (letta dal repository `hanzi`)

Hanzi salva tutto in `localStorage` (oggetto `D`, `schemaVersion` 10) e lo sincronizza su Supabase nella tabella
`user_data`: **una riga per utente**, colonna `payload jsonb` (= `D`), `updated_at`. Dentro `D`: `cards[]`
(parole: `id, zh, py, it, cats, tags, ex, exPy, exIt, dictId, added`), `dict[]` (dizionario personale:
`id, zh, py, pos, it, tags, ex, cat, ts`; le voci senza `py` o `it` sono le «Bozze»), `srs{}` (stato FSRS,
chiave = id carta), `log[]`, `sents[]`, `notes[]`, `set`, `del{}` (lapidi). Ogni elemento ha `u` (ultima modifica).

### Mapping

| Hanzi                                              | Interactive Hanzi                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `D.dict[]` + `D.cards[]` con stessi `zh` + `py`    | **un solo** `lexical_items`; `legacy_dict_id` e `legacy_card_id` ricordano ciascuna origine |
| `zh` / `py` / `it`                                 | `characters` / `pinyin` (+ `pinyin_key` calcolato dall'importatore) / `meaning`             |
| `pos`, `tags`, `cats`, `ex`, `exPy`, `exIt`, `img` | `lexical_items.extra` (jsonb), nessuna perdita                                              |
| voce di `D.dict` senza `py` o `it` (Bozza)         | `drafts` con `kind='note'`, `text=zh`, `legacy_id`, `extra`                                 |
| `D.srs[...]`, `D.log[]`                            | **restano in Hanzi SRS**; il legame è `legacy_card_id` = chiave di `D.srs`                  |
| `D.sents`, `D.notes`, `D.set`                      | fuori scopo per ora (da decidere nella PARTE 10)                                            |

`u` (millisecondi) → `updated_at` all'importazione. Le lapidi `D.del` → `deleted_at`.

### Migrazione in tre tappe (decisa 2026-12-09)

Ogni tappa richiede: backup completo, aumento di `schemaVersion`, test su dati finti. In ogni momento
**un solo scrittore per ogni dato**. Il lavoro su Hanzi avviene su un branch dedicato, con pull request
controllata prima del merge.

1. **Tappa 1** – Interactive Hanzi scrive nelle nuove tabelle. Uno script una tantum, **idempotente**
   (upsert su `legacy_dict_id` / `legacy_card_id` / `legacy_id`), copia il JSON di `user_data` nelle tabelle.
   Hanzi non cambia.
2. **Tappa 2** – Hanzi legge il vocabolario dalle tabelle, mantenendo il ripasso collegato per id.
3. **Tappa 3** – il campo `payload` viene dismesso, solo dopo un periodo senza errori.

### Sicurezza di `user_data`

RLS attiva. Le policy devono usare `(select auth.uid()) = user_id` per lettura, inserimento e modifica.
Non disattivare mai la RLS. Verifica sul progetto reale: vedi `docs/supabase-setup.md`.

### Contratto tra le app

- `lexical_items` è l'entità comune; il ripasso di Hanzi SRS resta in Hanzi (non in `lexical_items`).
- Hanzi SRS → Interactive Hanzi: dalla parola, `occurrences` → `contents`.
- Interactive Hanzi → Hanzi SRS: parola + occorrenza (frase, fonte, timestamp).
- Completato nella PARTE 10.

## 6. Come applicare

Con la CLI Supabase: `supabase link --project-ref <ref>` poi `supabase db push`.
Nessun segreto nel repository.

## Regola di `pinyin_key` (dalla PARTE 4)

Sillabe in minuscolo con tono numerico, senza spazi: `yin2hang2`. Tono neutro = `5` (`de5`), ü = `v` (`lv4`).
Calcolata da `pinyinKey()` in `src/lexicon/annotate.js`; l'importatore da Hanzi (tappa 1) deve usare la stessa funzione.

## Contesto dei salvataggi (PARTE 7, migrazione 5)

`saves` ricorda anche **dove** è nato il salvataggio: `timestamp_ms` (momento nel video/audio), `segment_ref`
(id del segmento della trascrizione) e `translation`. Una parola salvata copia questi campi dall'occorrenza;
una frase salvata (`kind='sentence'`, senza parola) li porta da sola. `occurrences.segment_ref` rispecchia il campo locale.
Dedup: una frase è unica per utente + contenuto + segmento + istante + testo (`saves_sentence_uq`).
Le raccolte contengono contenuti e parole (`collection_contents`, `collection_lexical_items`); una frase si ritrova
tramite il suo contenuto. Le bozze (`drafts`) non sono salvataggi: nessuna riga in `saves` finché non si salva davvero.
