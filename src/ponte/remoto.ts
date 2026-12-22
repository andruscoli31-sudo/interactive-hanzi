// Accesso a Supabase per la sincronizzazione comune: legge hanzi_righe e scrive con hanzi_invia. File IDENTICO nei due repository.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Remoto, RigaRemota } from './sincro';

/** Il file SQL non è ancora stato eseguito nel progetto Supabase. */
export class ServerDaPreparare extends Error {
  constructor() {
    super('server-da-preparare');
  }
}
const MANCA = new Set(['PGRST205', 'PGRST202', '42P01', '42883']);
function controlla(e: { code?: string; message: string } | null): void {
  if (!e) return;
  if (e.code && MANCA.has(e.code)) throw new ServerDaPreparare();
  throw new Error(e.message);
}

export function remotoSupabase(client: () => Promise<SupabaseClient>): Remoto {
  return {
    async utente() {
      const { data } = await (await client()).auth.getSession();
      return data.session?.user.id ?? null;
    },
    async scarica(app, dopo, limite) {
      const { data, error } = await (
        await client()
      )
        .from('hanzi_righe')
        .select('app, tabella, id:riga_id, aggiornato, eliminato, dispositivo, dati, seq')
        .eq('app', app)
        .gt('seq', dopo)
        .order('seq', { ascending: true })
        .limit(limite);
      controlla(error);
      return (data ?? []) as unknown as RigaRemota[];
    },
    async invia(righe) {
      const { data, error } = await (await client()).rpc('hanzi_invia', { righe });
      controlla(error);
      return Number(data ?? 0);
    },
  };
}
