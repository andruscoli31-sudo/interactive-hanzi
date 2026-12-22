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
