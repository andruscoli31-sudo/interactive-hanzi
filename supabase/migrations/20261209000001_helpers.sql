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
