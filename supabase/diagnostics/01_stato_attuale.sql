-- SOLA LETTURA. Fotografia del database prima di applicare le migrazioni 20261209000001–5.
-- Si può incollare nel SQL Editor di Supabase oppure lanciare con scripts/db-preflight.sh.
-- Non contiene e non stampa dati personali (solo nomi, conteggi, definizioni).
begin read only;

\echo '== 1. Tabelle in public (con RLS e forza RLS) =='
select c.relname as tabella, c.relrowsecurity as rls_attiva, c.relforcerowsecurity as rls_forzata,
       (select count(*) from pg_policy p where p.polrelid = c.oid) as n_policy
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r','p') order by 1;

\echo '== 2. CONFLITTI POSSIBILI con le migrazioni (devono essere tutti "no") =='
select o.nome, case when e.exists then 'SÌ — GIÀ ESISTE: la migrazione lo creerebbe/sostituirebbe' else 'no' end as gia_presente
from (values ('table public.user_settings'), ('table public.sources'), ('table public.contents'),
             ('table public.transcripts'), ('table public.transcript_segments'), ('table public.lexical_items'),
             ('table public.occurrences'), ('table public.collections'), ('table public.collection_contents'),
             ('table public.collection_lexical_items'), ('table public.saves'), ('table public.drafts'),
             ('function public.touch_row()'), ('function public.touch_settings()')) as o(nome)
cross join lateral (
  select case split_part(o.nome, ' ', 1)
    when 'table' then to_regclass(split_part(o.nome, ' ', 2)) is not null
    else to_regprocedure(split_part(o.nome, ' ', 2)) is not null end as exists) e
order by 1;

\echo '== 3. Funzioni in public (nome, argomenti) =='
select p.proname, pg_get_function_identity_arguments(p.oid) as argomenti
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 1;

\echo '== 4. Colonne delle tabelle in public =='
select table_name, string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position) as colonne
from information_schema.columns where table_schema = 'public' group by 1 order by 1;

\echo '== 5. Policy RLS esistenti =='
select tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2;

\echo '== 6. Trigger in public =='
select event_object_table as tabella, trigger_name, action_timing, event_manipulation
from information_schema.triggers where trigger_schema = 'public' order by 1, 2;

\echo '== 7. Migrazioni già registrate (se la tabella esiste) =='
select to_regclass('supabase_migrations.schema_migrations') is not null as tabella_migrazioni_presente;

\echo '== 8. Estensioni =='
select extname from pg_extension order by 1;

\echo '== 9. Accesso del ruolo anon alle tabelle (atteso: nessuna riga per le tabelle nuove) =='
select table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon' order by 1, 2;

rollback;
