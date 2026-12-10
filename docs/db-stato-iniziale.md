# Stato del database prima delle migrazioni — report

Data: 2026-12-10 · Progetto: `efbbdrjjtebllokjvvxb` (condiviso con Hanzi SRS)

## Cosa NON è stato possibile fare da questa sessione

La lettura dello stato reale **non è stata eseguita**, per tre motivi verificati:

1. la rete di questa sessione blocca `efbbdrjjtebllokjvvxb.supabase.co` (HTTP 403 dal proxy dell'ambiente);
2. la Supabase CLI non è installata;
3. non ho credenziali del database (e, per regola, non vanno scritte in chat, nei file o nei commit).

Quindi **nessuna query è stata eseguita sul database e nulla è stato applicato** (né `db push` né `--dry-run`).

## Cosa si sa con certezza

- Dall'errore dell'app: `404 … Could not find the table 'public.lexical_items' in the schema cache` → la tabella
  `lexical_items` non è visibile all'API (non esiste, oppure la cache dello schema non è aggiornata).
- Le migrazioni nel repository sono **5**, non 4: `…000005_save_context.sql` (aggiunge colonne a `saves`/`occurrences`, tabelle create
  dalla migrazione 2) è stata aggiunta con la PARTE 7.

## Cosa fanno le migrazioni sugli oggetti che potrebbero esistere già (analisi del codice)

| Migrazione | Istruzioni che toccano oggetti potenzialmente già presenti                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1          | `create or replace function public.touch_row()` → **sostituirebbe** una funzione omonima se Hanzi ne avesse una.                         |
| 2          | `create table` (senza `if not exists`) di 12 tabelle, tra cui **`user_settings`**; `create or replace function public.touch_settings()`. |
| 3          | RLS + policy `<tabella>_owner` **solo** sulle 12 tabelle nuove. `user_data` e le tabelle di Hanzi non sono nominate.                     |
| 4–5        | `alter table … add column` solo su `lexical_items`, `drafts`, `saves`, `occurrences` (create dalle migrazioni 2).                        |

Nessuna migrazione contiene `DROP`, `DELETE`, `TRUNCATE`, né modifica `user_data`. Se una tabella delle 12 esistesse già, il `create table`
**fallisce** (nessuna perdita di dati, la migrazione si ferma); le due `create or replace function` sono invece l'unico punto che potrebbe
**sovrascrivere** qualcosa in silenzio, ed è per questo che il controllo qui sotto è obbligatorio.

## Controllo da eseguire PRIMA (sola lettura)

```
export DATABASE_URL='postgresql://postgres:<password>@db.efbbdrjjtebllokjvvxb.supabase.co:5432/postgres'   # solo nel tuo terminale
bash scripts/db-preflight.sh        # scrive docs/db-stato-iniziale.txt (transazione read only)
```

Oppure incolla `supabase/diagnostics/01_stato_attuale.sql` nel SQL Editor (togli le righe che iniziano con `\echo`).
La **sezione 2** deve mostrare «no» ovunque. Se compare «SÌ» (soprattutto `user_settings`, `touch_row()`, `touch_settings()`):
**non applicare** le migrazioni e mandami il report: servirà una migrazione su misura (da mostrare e confermare prima).
Lo script è stato provato in locale su un Postgres in memoria: 0 conflitti su database vuoto, 14 su uno già migrato.

## Poi (solo dopo la tua conferma esplicita)

```
supabase link --project-ref efbbdrjjtebllokjvvxb
supabase migration list
supabase db push --dry-run          # incolla qui l'output
supabase db push                    # SOLO dopo conferma
```

Dopo l'applicazione: eseguire di nuovo il controllo, e le verifiche 3 e 4 di `docs/supabase-setup.md` §5 (RLS attiva, policy con
`(select auth.uid())`, nessun accesso per `anon`). Se l'API continua a dare 404 subito dopo il push: `notify pgrst, 'reload schema';`.
