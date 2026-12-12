-- Migrazione 6: l'indice di deduplicazione delle occorrenze deve usare segment_ref (testo), come l'archivio
-- locale (src/library/repo.js) e la chiave di sincronizzazione (src/sync/engine.js). Prima usava segment_id
-- (uuid, sempre vuoto da Interactive Hanzi): due occorrenze della stessa parola nello stesso punto del video
-- ma in segmenti diversi venivano accettate in locale e rifiutate dal database con 409 «duplicate key».
drop index if exists public.occurrences_dedup_uq;
create unique index occurrences_dedup_uq on public.occurrences (
  user_id, lexical_item_id, content_id,
  coalesce(segment_ref, ''),
  coalesce(timestamp_ms, -1)
) where deleted_at is null;
