-- Interactive Hanzi: migrazioni 1-5 in un solo file, da incollare nel SQL Editor di Supabase (tutto in una transazione:
-- se qualcosa fallisce, non viene applicato nulla). Non tocca user_data né le tabelle di Hanzi SRS.
begin;

-- ===== 20261209000001_helpers.sql =====
-- Interactive Hanzi / Hanzi SRS – schema condiviso, migrazione 1: funzioni di supporto.

-- Trigger comune: aggiorna updated_at e incrementa version a ogni UPDATE.
-- Serve alla strategia di conflitto (vedi docs/schema.md §3).
create or replace function public.touch_row()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  -- created_at, id e user_id non si modificano mai.
  new.created_at := old.created_at;
  new.id := old.id;
  new.user_id := old.user_id;
  return new;
end;
$$;

-- ===== 20261209000002_core_tables.sql =====
-- Migrazione 2: tabelle del modello dati condiviso.
-- Convenzioni (ogni tabella):
--   id uuid PK stabile, user_id proprietario, created_at, updated_at,
--   version (concorrenza ottimistica), deleted_at (cancellazione logica per la sync).
-- unique (id, user_id) permette FK composite che impediscono riferimenti tra utenti diversi.

-- ───────── Sources ─────────
create table public.sources (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('rss', 'manual', 'youtube')),
  title       text not null,
  url         text,
  category    text check (category in ('video','music','news','text','blog','other')),
  enabled     boolean not null default true,
  last_fetched_at timestamptz,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id)
);
-- Dedup: stessa URL di fonte una sola volta per utente (tra le righe non cancellate).
create unique index sources_user_url_uq on public.sources (user_id, url)
  where url is not null and deleted_at is null;

-- ───────── Content ─────────
create table public.contents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  source_id   uuid,
  type        text not null check (type in ('video','music','news','text','blog','other')),
  title       text not null,
  url         text,
  canonical_url text,
  excerpt     text,              -- solo estratto: mai il testo completo di articoli protetti
  language    text not null default 'zh-Hans',
  media       jsonb not null default '{}'::jsonb,     -- es. {"provider":"youtube","embed_id":"..","embeddable":true}
  metadata    jsonb not null default '{}'::jsonb,
  published_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id),
  foreign key (source_id, user_id) references public.sources (id, user_id) on delete set null (source_id)
);
create unique index contents_user_canonical_uq on public.contents (user_id, canonical_url)
  where canonical_url is not null and deleted_at is null;
create index contents_user_type_idx on public.contents (user_id, type, published_at desc);
create index contents_source_idx on public.contents (source_id);

-- ───────── Transcripts (+ segmenti) ─────────
create table public.transcripts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  content_id  uuid not null,
  format      text not null check (format in ('srt','vtt','text')),
  language    text not null default 'zh-Hans',
  origin      text not null default 'imported',      -- imported | provider | manual
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id),
  foreign key (content_id, user_id) references public.contents (id, user_id) on delete cascade
);
create index transcripts_content_idx on public.transcripts (content_id);

create table public.transcript_segments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  transcript_id uuid not null,
  position      integer not null check (position >= 0),
  start_ms      integer check (start_ms >= 0),
  end_ms        integer,
  text          text not null,
  translation   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       integer not null default 1,
  deleted_at    timestamptz,
  unique (id, user_id),
  check (end_ms is null or start_ms is null or end_ms >= start_ms),
  foreign key (transcript_id, user_id) references public.transcripts (id, user_id) on delete cascade
);
create unique index transcript_segments_pos_uq on public.transcript_segments (transcript_id, position)
  where deleted_at is null;

-- ───────── Lexical item (condiviso con Hanzi SRS) ─────────
create table public.lexical_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  characters  text not null check (length(characters) > 0),
  pinyin      text not null,                 -- con toni a segnale: nǐ hǎo
  pinyin_key  text not null,                 -- normalizzato, numerico: ni3 hao3 (chiave di dedup)
  meaning     text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id)
);
-- Dedup: stessi caratteri + stessa lettura = la stessa parola (行 háng ≠ 行 xíng).
create unique index lexical_items_dedup_uq on public.lexical_items (user_id, characters, pinyin_key)
  where deleted_at is null;
create index lexical_items_chars_idx on public.lexical_items (user_id, characters);

-- ───────── Occurrence ─────────
create table public.occurrences (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  lexical_item_id uuid not null,
  content_id  uuid not null,
  segment_id  uuid,
  sentence    text not null,
  timestamp_ms integer check (timestamp_ms >= 0),
  context     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id),
  foreign key (lexical_item_id, user_id) references public.lexical_items (id, user_id) on delete cascade,
  foreign key (content_id, user_id) references public.contents (id, user_id) on delete cascade,
  foreign key (segment_id, user_id) references public.transcript_segments (id, user_id) on delete set null (segment_id)
);
-- Dedup: stessa parola nella stessa posizione dello stesso contenuto = una sola occorrenza.
create unique index occurrences_dedup_uq on public.occurrences (
  user_id, lexical_item_id, content_id,
  coalesce(segment_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(timestamp_ms, -1)
) where deleted_at is null;
create index occurrences_content_idx on public.occurrences (content_id);
create index occurrences_item_idx on public.occurrences (lexical_item_id);

-- ───────── Collections (raccolte, cartelle annidabili) ─────────
create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  parent_id   uuid,
  name        text not null check (length(trim(name)) > 0),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id),
  foreign key (parent_id, user_id) references public.collections (id, user_id) on delete set null (parent_id),
  check (parent_id is distinct from id)
);
create unique index collections_name_uq on public.collections (
  user_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)
) where deleted_at is null;

-- Relazioni molti-a-molti (le righe di join sono eliminate davvero, non logicamente).
create table public.collection_contents (
  collection_id uuid not null,
  content_id    uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  position      integer not null default 0,
  added_at      timestamptz not null default now(),
  primary key (collection_id, content_id),
  foreign key (collection_id, user_id) references public.collections (id, user_id) on delete cascade,
  foreign key (content_id, user_id) references public.contents (id, user_id) on delete cascade
);

create table public.collection_lexical_items (
  collection_id   uuid not null,
  lexical_item_id uuid not null,
  user_id         uuid not null references auth.users (id) on delete cascade,
  position        integer not null default 0,
  added_at        timestamptz not null default now(),
  primary key (collection_id, lexical_item_id),
  foreign key (collection_id, user_id) references public.collections (id, user_id) on delete cascade,
  foreign key (lexical_item_id, user_id) references public.lexical_items (id, user_id) on delete cascade
);

-- ───────── Saves (salvataggi: parola o frase con contesto) ─────────
create table public.saves (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('word','sentence')),
  lexical_item_id uuid,
  occurrence_id   uuid,
  content_id  uuid,
  sentence    text,
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id),
  foreign key (lexical_item_id, user_id) references public.lexical_items (id, user_id) on delete cascade,
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete set null (occurrence_id),
  foreign key (content_id, user_id) references public.contents (id, user_id) on delete set null (content_id),
  check (kind <> 'word' or lexical_item_id is not null),
  check (kind <> 'sentence' or sentence is not null)
);
-- Dedup: una parola si salva una volta sola (l'azione "Add to Hanzi" è idempotente).
create unique index saves_word_uq on public.saves (user_id, lexical_item_id)
  where kind = 'word' and deleted_at is null;
create index saves_user_created_idx on public.saves (user_id, created_at desc);

-- ───────── Drafts (bozze) ─────────
create table public.drafts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('word','sentence','note')),
  lexical_item_id uuid,
  occurrence_id   uuid,
  content_id  uuid,
  text        text,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  deleted_at  timestamptz,
  unique (id, user_id),
  foreign key (lexical_item_id, user_id) references public.lexical_items (id, user_id) on delete cascade,
  foreign key (occurrence_id, user_id) references public.occurrences (id, user_id) on delete set null (occurrence_id),
  foreign key (content_id, user_id) references public.contents (id, user_id) on delete set null (content_id),
  check (kind <> 'word' or lexical_item_id is not null),
  check (kind <> 'note' or text is not null)
);

-- ───────── User settings ─────────
create table public.user_settings (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  settings    jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);

-- ───────── Trigger updated_at/version su tutte le tabelle con riga stabile ─────────
do $$
declare t text;
begin
  foreach t in array array[
    'sources','contents','transcripts','transcript_segments','lexical_items',
    'occurrences','collections','saves','drafts'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.touch_row()',
      t || '_touch', t);
  end loop;
end $$;
-- user_settings: la PK è user_id, non c'è colonna id.
create or replace function public.touch_settings()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  new.created_at := old.created_at;
  new.user_id := old.user_id;
  return new;
end $$;
create trigger user_settings_touch before update on public.user_settings
  for each row execute function public.touch_settings();

-- ===== 20261209000003_rls.sql =====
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

-- ===== 20261209000004_hanzi_legacy.sql =====
-- Migrazione 4: collegamento con i dati esistenti di Hanzi SRS (tabella user_data, payload jsonb).
-- Serve alla migrazione in tappe (docs/schema.md §5): importazione idempotente e ripasso collegato per id.
-- Lo stato di ripasso (D.srs) NON entra qui: resta in Hanzi SRS, legato alla carta da legacy_card_id.

alter table public.lexical_items
  add column legacy_dict_id text,   -- D.dict[].id
  add column legacy_card_id text,   -- D.cards[].id (chiave di D.srs)
  add column extra jsonb not null default '{}'::jsonb;  -- campi Hanzi senza colonna: pos, tags, cats, ex, exPy, exIt, img…

-- Una voce di Hanzi corrisponde a una sola parola per utente: base dell'upsert idempotente.
create unique index lexical_items_legacy_dict_uq on public.lexical_items (user_id, legacy_dict_id)
  where legacy_dict_id is not null and deleted_at is null;
create unique index lexical_items_legacy_card_uq on public.lexical_items (user_id, legacy_card_id)
  where legacy_card_id is not null and deleted_at is null;

-- Le Bozze di Hanzi (voci di D.dict senza pinyin o traduzione) diventano bozze di tipo "note".
alter table public.drafts
  add column legacy_id text,
  add column extra jsonb not null default '{}'::jsonb;
create unique index drafts_legacy_uq on public.drafts (user_id, legacy_id)
  where legacy_id is not null and deleted_at is null;

-- ===== 20261209000005_save_context.sql =====
-- Migrazione 5 (PARTE 7): contesto completo dei salvataggi, uguale a quello dell'archivio locale (src/library/repo.js).
-- Una frase salvata ricorda fonte (content_id), momento (timestamp_ms), segmento (segment_ref) e traduzione.

alter table public.saves
  add column timestamp_ms integer check (timestamp_ms >= 0),
  add column segment_ref  text,
  add column translation  text;

alter table public.occurrences
  add column segment_ref text;

-- Dedup delle frasi: stessa frase, stessa fonte, stesso punto = un solo salvataggio.
create unique index saves_sentence_uq on public.saves (
  user_id,
  coalesce(content_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(segment_ref, ''),
  coalesce(timestamp_ms, -1),
  sentence
) where kind = 'sentence' and deleted_at is null;

-- ===== 20261212000006_occurrences_dedup_segment_ref.sql =====
-- Migrazione 6: l'indice di deduplicazione delle occorrenze usa segment_ref (testo), come l'archivio locale.
drop index if exists public.occurrences_dedup_uq;
create unique index occurrences_dedup_uq on public.occurrences (
  user_id, lexical_item_id, content_id,
  coalesce(segment_ref, ''),
  coalesce(timestamp_ms, -1)
) where deleted_at is null;

commit;
notify pgrst, 'reload schema';
