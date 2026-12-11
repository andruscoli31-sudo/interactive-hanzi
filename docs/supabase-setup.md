# Supabase: collegare il progetto e applicare le migrazioni

Progetto esistente: **andruscoli31-sudo's Project** (database condiviso con Hanzi SRS).
Le migrazioni sono **solo additive**: creano tabelle nuove e non toccano `user_data`.
La password del database la digiti tu nel terminale quando richiesta: non incollarla in chat né nei file.

## 0. Prerequisiti

- Il repository `interactive-hanzi` sul tuo computer (cartella `supabase/migrations/` con 4 file).
- Supabase CLI: `brew install supabase/tap/supabase` (macOS) oppure `npm i -g supabase`.
  Verifica con `supabase --version`.

## 1. Backup (obbligatorio, prima di toccare il database condiviso)

- In Hanzi: **Vocabolario → Esporta** (backup JSON completo) e conserva il file.
- Dashboard Supabase → _Database → Backups_: annota l'ultimo backup disponibile (il piano gratuito
  può non offrire il ripristino a un punto nel tempo: il JSON di Hanzi è la tua rete di sicurezza).

## 2. Collega il progetto

```bash
cd interactive-hanzi
supabase login                    # apre il browser
supabase init                     # crea supabase/config.toml; se chiede di generare file VS Code/IntelliJ rispondi n
supabase link --project-ref <REF> # <REF> = Dashboard → Project Settings → General → Reference ID
```

`link` chiede la password del database (Project Settings → Database → _Reset database password_ se non la ricordi:
attenzione, resettarla disconnette chi la usa; Hanzi usa le chiavi API, non la password).

## 3. Controlla cosa verrà applicato

```bash
supabase db push --dry-run
```

Deve elencare **4 migrazioni** (`…000001_helpers` … `…000004_hanzi_legacy`). Nessuna istruzione su `user_data`.
Se compaiono altre migrazioni o errori di nomi già esistenti, fermati e chiedimelo.

## 4. Applica

```bash
supabase db push
```

## 5. Verifica sul progetto reale (SQL Editor del dashboard)

```sql
-- a) RLS attiva e forzata su tutte le tabelle nuove (atteso: true / true su ogni riga)
select relname, relrowsecurity, relforcerowsecurity from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and relname <> 'user_data' order by relname;

-- b) Policy delle tabelle nuove (atteso: una '<tabella>_owner' per tabella, ruolo authenticated)
select tablename, policyname, roles, cmd, qual, with_check from pg_policies
where schemaname = 'public' and tablename <> 'user_data' order by tablename;

-- c) user_data: RLS attiva e policy corrette
select relrowsecurity from pg_class where relname = 'user_data';   -- atteso: true
select policyname, cmd, roles, qual, with_check from pg_policies where tablename = 'user_data';
-- Atteso: lettura, inserimento e modifica con ( SELECT auth.uid() ) = user_id
-- (SELECT: nella colonna qual; INSERT: in with_check; UPDATE: in entrambe).

-- d) anon non ha accesso alle tabelle nuove (atteso: nessuna riga)
select grantee, table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon' and table_name <> 'user_data';
```

Mandami **solo i risultati** (non chiavi né password). Se (c) mostra policy diverse, non modificarle da solo:
le correggiamo insieme in una migrazione versionata. **Non disattivare mai la RLS.**

## 6. Prova di accesso (facoltativa)

Con la chiave _anon_ pubblica (Project Settings → API) una richiesta REST a una tabella nuova deve dare
errore di permesso o lista vuota, mai dati. Non incollare la chiave in chat.

## 7. Funzione feed (PARTE 6)

La funzione `feed` legge i feed RSS/Atom e le pagine dei link manuali (dettagli in `docs/feeds.md`).

```
supabase functions deploy feed
supabase secrets set APP_PUBLIC_KEY=<la chiave pubblica anon/publishable dell'app>   # facoltativo, consigliato
supabase secrets set ALLOWED_ORIGINS=https://<altro-dominio>                         # facoltativo
```

- `supabase/config.toml` pubblica `feed` e `youtube` **senza verifica JWT** (`verify_jwt = false`): le chiavi
  publishable (`sb_publishable_…`) non sono JWT e con la verifica attiva il gateway risponderebbe 401 «Invalid JWT»
  senza intestazioni CORS, e l'app mostrerebbe solo «Non riesco a raggiungere il servizio dei feed». Al suo posto la
  funzione controlla da sé la chiave (`APP_PUBLIC_KEY`, intestazione `apikey` o `Bearer`) e le origini.
- Origini sempre ammesse: `https://andruscoli31-sudo.github.io` (GitHub Pages), `https://localhost` e
  `capacitor://localhost` (app Android), `http://localhost[:8080]` (sviluppo). `ALLOWED_ORIGINS` aggiunge le altre.
- L'app manda `apikey` sempre e `Authorization: Bearer` solo con la chiave anon classica (JWT).
- La chiave pubblica si inserisce nell'app in Impostazioni › Account e sincronizzazione. Mai la chiave `service_role`/`sb_secret_…`.
- Verifica: `curl -H "apikey: <chiave pubblica>" "https://<progetto>.supabase.co/functions/v1/feed?mode=feed&url=https://feeds.bbci.co.uk/zhongwen/simp/rss.xml"`
  deve dare `{"ok":true,…}`; 404 `NOT_FOUND` = funzione non pubblicata; 401 = chiave diversa da `APP_PUBLIC_KEY`.

## 8. Funzione youtube (PARTE 12)

Ricerca video su YouTube (`docs/youtube.md`). La chiave dell'API di YouTube resta **solo** come segreto della funzione.

1. Google Cloud Console → crea/scegli un progetto → abilita **YouTube Data API v3** → Credenziali → crea una **chiave API**
   e limitala a quella API. (Quota gratuita: 10 000 unità al giorno, una ricerca ne costa ~101: circa 99 ricerche al giorno.)
2. Distribuisci e imposta i segreti (la chiave NON va in chat, nei file o nel frontend):

```
supabase secrets set YOUTUBE_API_KEY=<la tua chiave Google>
supabase secrets set APP_PUBLIC_KEY=<la chiave pubblica anon/publishable dell'app>
supabase functions deploy youtube   # verify_jwt = false già in supabase/config.toml
```

- `--no-verify-jwt` serve se usi le nuove chiavi **publishable** (`sb_publishable_…`), che non sono JWT: la verifica
  automatica le rifiuterebbe. In questo caso la funzione controlla da sé l'intestazione `apikey` (`APP_PUBLIC_KEY`),
  consente solo le origini di `ALLOWED_ORIGINS` e limita a 20 ricerche ogni 10 minuti per indirizzo.
  Se usi la chiave **anon** classica (JWT) puoi omettere `--no-verify-jwt`.
- Verifica: `curl -H "apikey: <chiave pubblica>" "https://<progetto>.supabase.co/functions/v1/youtube?q=中文新闻"`.

## Poi

Importazione dei dati di Hanzi (Tappa 1 in `docs/schema.md` §5) solo dopo questi controlli.
