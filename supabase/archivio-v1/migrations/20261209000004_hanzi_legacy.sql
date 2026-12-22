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
