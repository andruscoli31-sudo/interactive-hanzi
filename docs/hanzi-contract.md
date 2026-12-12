# Contratto dati tra Interactive Hanzi e Hanzi SRS

Elenca **cosa** Interactive Hanzi scrive nel database condiviso per «Invia a Hanzi» e **cosa** Hanzi SRS legge. Nessuna colonna nuova:
si usano solo le colonne e i campi `extra` già previsti dalle migrazioni (`supabase/migrations/`, in particolare la 4).
Se serve cambiare qualcosa, prima una migrazione versionata e questo documento.

## Chi scrive, chi legge

| Dato                             | Scrive                             | Legge                                     |
| -------------------------------- | ---------------------------------- | ----------------------------------------- |
| `lexical_items`, `drafts`        | Interactive Hanzi (motore di sync) | Hanzi SRS (**solo lettura**)              |
| `user_data.payload` (D di Hanzi) | Hanzi SRS                          | Interactive Hanzi (Tappa 1, solo lettura) |

Un solo scrittore per dato. Hanzi non scrive mai in `lexical_items` né in `drafts`.

## `lexical_items` (una riga per parola, chiave: `user_id` + `characters` + `pinyin_key`)

| Colonna / campo                    | Significato                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| `characters`                       | caratteri (semplificati)                                                      |
| `pinyin`                           | pinyin con toni, sillabe unite (`yínháng`)                                    |
| `legacy_card_id`, `legacy_dict_id` | presenti solo se la parola viene da Hanzi (Tappa 1): Hanzi la ignora, c'è già |
| `created_at`                       | quando la parola è stata creata (timestamptz, ISO)                            |
| `extra.hanzi.py`                   | pinyin da usare in Hanzi                                                      |
| `extra.hanzi.it`                   | traduzione **italiana**, solo se l'ha scritta l'utente                        |
| `extra.hanzi.enProv`               | inglese **provvisorio** (CC-CEDICT): non è mai la traduzione italiana         |
| `extra.hanzi.ex`                   | frase d'esempio                                                               |
| `extra.hanzi.tags`                 | elenco di tag (array di testi)                                                |
| `extra.hanzi.cat`                  | categoria (`Vocaboli`, `Frasi`, `Testi`)                                      |

`extra.hanzi` esiste solo per le parole inviate: **è il segno «inviata»** per Hanzi. I campi si riempiono solo se vuoti (mai sovrascritti).

## `drafts` (bozze; per Hanzi contano quelle di parola: `kind = 'word'`)

| Colonna / campo   | Significato                                                                    |
| ----------------- | ------------------------------------------------------------------------------ |
| `lexical_item_id` | la parola                                                                      |
| `kind`            | `word`, `sentence`, `note`                                                     |
| `created_at`      | data e ora di creazione della bozza (non cambia mai)                           |
| `extra.fields`    | campi in preparazione: `it`, `ex`, `tags`, `cat`, `enProv` (stessi nomi sopra) |
| `extra.sent_at`   | istante dell'invio (millisecondi); assente = non inviata                       |

## Come arriva una parola in Hanzi

1. In Interactive: bozza → «Invia a Hanzi». **Resta sul dispositivo**: scrive `extra.sent_at` e `lexical_items.extra.hanzi` nell'archivio locale.
2. Sincronizzazione (parte da sola, o «Sincronizza ora»): le righe arrivano nel database. Solo da qui Hanzi le può leggere. Nell'interfaccia lo stato di ogni bozza è
   **Non inviata → Inviata · da sincronizzare → Sincronizzata con Hanzi**.
3. Alla sua sincronizzazione Hanzi legge `lexical_items` e `drafts` (non cancellate) e porta nelle Bozze le parole con `extra.hanzi`, **senza duplicati**
   (chiave: caratteri + pinyin senza toni), con data di creazione e di invio.

## Verifica automatica

`tests/bridge-flow.test.js` esegue «crea bozza → invia → sincronizza» su Postgres vero (PGlite, RLS) e confronta le righe lette con
`tests/fixtures/hanzi-contract.json`. Lo **stesso file** è in `hanzi` come `tests/fixtures/ih-contract.json`, dove lo legge il test di `ihImport`.
Se un campo cambia qui il test fallisce; per rigenerare il file: `UPDATE_CONTRACT=1 npx vitest run tests/bridge-flow.test.js`, poi copiarlo in `hanzi`.
