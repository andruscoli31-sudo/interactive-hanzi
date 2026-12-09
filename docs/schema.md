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

## 5. Contratto con Hanzi SRS (bozza, completato nella PARTE 10)

- `lexical_items` è l'entità comune. Hanzi SRS può avere propri campi di ripasso (FSRS) in
  **tabelle separate** che referenziano `lexical_items(id, user_id)`; Interactive Hanzi non li tocca.
- Hanzi SRS → Interactive Hanzi: dalla parola, `occurrences` → `contents`.
- Interactive Hanzi → Hanzi SRS: parola + occorrenza (frase, fonte, timestamp).
- **Da allineare:** se Hanzi SRS ha già una tabella di parole con altri nomi/chiavi, va mappata
  qui prima di applicare le migrazioni al database condiviso (nessuna entità duplicata).

## 6. Come applicare

Con la CLI Supabase: `supabase link --project-ref <ref>` poi `supabase db push`.
Nessun segreto nel repository.
