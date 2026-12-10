// Configurazione del servizio dei feed (funzione Supabase `feed`). Vuota finché la funzione non è pubblicata:
// l'app lo dichiara e continua a funzionare (link manuali con titolo scritto a mano, lettore, ecc.).
// Dopo `supabase functions deploy feed` (docs/supabase-setup.md §5) scrivi qui l'indirizzo della funzione e la
// chiave PUBBLICA «anon» del progetto (la chiave anon è fatta per stare nel frontend: i dati sono protetti dalla RLS).
// NON incollare mai qui la chiave «service_role» né la password del database.
import { readStoredConfig } from './config-store.js';

const injected = globalThis.__IH_CONFIG__ ?? {}; // usato dai test end-to-end
let stored = {};
try {
  stored = readStoredConfig(globalThis.localStorage); // chiave pubblica inserita nell'app
} catch {
  /* nessun localStorage */
}

export const config = {
  supabaseUrl: injected.supabaseUrl ?? 'https://efbbdrjjtebllokjvvxb.supabase.co', // impostazioni nel database
  feedUrl: injected.feedUrl ?? 'https://efbbdrjjtebllokjvvxb.supabase.co/functions/v1/feed',
  youtubeUrl:
    injected.youtubeUrl ?? 'https://efbbdrjjtebllokjvvxb.supabase.co/functions/v1/youtube', // ricerca YouTube
  // Solo la chiave PUBBLICA (anon / publishable). Una chiave «secret» o «service_role» non va MAI qui.
  anonKey: injected.anonKey ?? stored.anonKey ?? '',
};
