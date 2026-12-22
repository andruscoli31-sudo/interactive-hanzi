-- Hanzi Studio + Interactive Hanzi: sincronizzazione comune. Da incollare una volta nell'editor SQL del progetto di Studio.
-- Si può rieseguire. Aggiunge soltanto: non cancella e non modifica nessuna tabella esistente (backups resta com'è).

-- 1) Backup di Studio: colonna del dispositivo (la stessa della migrazione 0003 di hanzi-studio).
do $$ begin
  if to_regclass('public.backups') is not null then
    alter table public.backups add column if not exists device_id text;
    update public.backups set device_id = payload->>'deviceId'
      where device_id is null and nullif(payload->>'deviceId', '') is not null;
    create index if not exists backups_user_device_created_idx on public.backups (user_id, device_id, created_at desc);
  end if;
end $$;

-- 2) Una riga per ogni riga sincronizzata delle due app e del ponte.
create table if not exists public.hanzi_righe (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  app text not null check (app in ('studio', 'interactive', 'ponte')),
  tabella text not null check (length(tabella) between 1 and 40),
  riga_id text not null check (length(riga_id) between 1 and 300),
  seq bigint not null,
  aggiornato timestamptz not null,
  eliminato boolean not null default false,
  dispositivo text not null default '',
  dati jsonb,
  primary key (user_id, app, tabella, riga_id)
);
create unique index if not exists hanzi_righe_seq_idx on public.hanzi_righe (user_id, seq);

-- 3) Cronologia: la versione di prima di ogni riga cambiata, consultabile dal proprietario.
create table if not exists public.hanzi_storia (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  app text not null, tabella text not null, riga_id text not null,
  aggiornato timestamptz not null, dispositivo text not null, dati jsonb,
  sostituito_il timestamptz not null default now()
);
create index if not exists hanzi_storia_riga_idx on public.hanzi_storia (user_id, app, tabella, riga_id, id desc);

create table if not exists public.hanzi_contatori (
  user_id uuid primary key references auth.users (id) on delete cascade,
  seq bigint not null default 0
);

alter table public.hanzi_righe enable row level security;
alter table public.hanzi_storia enable row level security;
alter table public.hanzi_contatori enable row level security;

-- Dal client si legge soltanto, e solo il proprio. Si scrive esclusivamente con la funzione hanzi_invia.
revoke all on public.hanzi_righe, public.hanzi_storia, public.hanzi_contatori from anon, authenticated;
grant select on public.hanzi_righe, public.hanzi_storia to authenticated;
drop policy if exists hanzi_righe_mie on public.hanzi_righe;
create policy hanzi_righe_mie on public.hanzi_righe for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists hanzi_storia_mia on public.hanzi_storia;
create policy hanzi_storia_mia on public.hanzi_storia for select to authenticated using (user_id = (select auth.uid()));

-- 4) Invio: vince la modifica più recente; arrivi e ricevute del ponte non cambiano mai dopo la prima scrittura.
create or replace function public.hanzi_invia(righe jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  io uuid := auth.uid();
  r jsonb;
  vecchia public.hanzi_righe%rowtype;
  quando timestamptz;
  n bigint;
  scritte integer := 0;
begin
  if io is null then raise exception 'accesso richiesto' using errcode = '42501'; end if;
  if jsonb_typeof(righe) <> 'array' or jsonb_array_length(righe) > 1000 then
    raise exception 'blocco non valido' using errcode = '22023';
  end if;
  insert into public.hanzi_contatori (user_id) values (io) on conflict do nothing;
  -- Il blocco sulla riga del contatore mette in fila gli invii: chi legge per numero non salta nulla.
  select seq into n from public.hanzi_contatori where user_id = io for update;
  for r in select * from jsonb_array_elements(righe) loop
    quando := least((r->>'aggiornato')::timestamptz, now() + interval '5 minutes');
    select * into vecchia from public.hanzi_righe
      where user_id = io and app = r->>'app' and tabella = r->>'tabella' and riga_id = r->>'id';
    if found then
      if r->>'app' = 'ponte' and r->>'tabella' in ('arrivi', 'ricevute') then continue; end if;
      if r->>'app' = 'studio' and r->>'tabella' = 'events' then continue; end if;
      if vecchia.aggiornato > quando then continue; end if;
      if vecchia.dati is not distinct from nullif(r->'dati', 'null'::jsonb)
        and vecchia.eliminato = coalesce((r->>'eliminato')::boolean, false) then continue; end if;
      if not (r->>'app' = 'ponte') then
        insert into public.hanzi_storia (user_id, app, tabella, riga_id, aggiornato, dispositivo, dati)
          values (io, vecchia.app, vecchia.tabella, vecchia.riga_id, vecchia.aggiornato, vecchia.dispositivo, vecchia.dati);
      end if;
    end if;
    n := n + 1;
    insert into public.hanzi_righe (user_id, app, tabella, riga_id, seq, aggiornato, eliminato, dispositivo, dati)
      values (io, r->>'app', r->>'tabella', r->>'id', n, quando, coalesce((r->>'eliminato')::boolean, false),
              coalesce(r->>'dispositivo', ''), nullif(r->'dati', 'null'::jsonb))
      on conflict (user_id, app, tabella, riga_id) do update set
        seq = excluded.seq, aggiornato = excluded.aggiornato, eliminato = excluded.eliminato,
        dispositivo = excluded.dispositivo, dati = excluded.dati;
    scritte := scritte + 1;
  end loop;
  update public.hanzi_contatori set seq = n where user_id = io;
  return scritte;
end $$;
revoke all on function public.hanzi_invia(jsonb) from public, anon;
grant execute on function public.hanzi_invia(jsonb) to authenticated;

notify pgrst, 'reload schema';
select 'Fatto: sincronizzazione comune pronta' as esito;
