-- Migrazione 3: Row Level Security. Ogni riga è visibile e modificabile solo dal proprietario.
-- Il ruolo anon non ha alcun accesso. Nessuna policy usa service_role: le chiavi di servizio
-- restano nelle funzioni serverless e bypassano la RLS per progetto Supabase.

do $$
declare t text;
begin
  foreach t in array array[
    'sources','contents','transcripts','transcript_segments','lexical_items','occurrences',
    'collections','collection_contents','collection_lexical_items','saves','drafts','user_settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (user_id = (select auth.uid()))
         with check (user_id = (select auth.uid()))',
      t || '_owner', t);
  end loop;
end $$;
