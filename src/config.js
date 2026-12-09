// Configurazione del servizio dei feed (funzione Supabase `feed`). Vuota finché la funzione non è pubblicata:
// l'app lo dichiara e continua a funzionare (link manuali con titolo scritto a mano, lettore, ecc.).
// Dopo `supabase functions deploy feed` (docs/supabase-setup.md §5) scrivi qui l'indirizzo della funzione e la
// chiave PUBBLICA «anon» del progetto (la chiave anon è fatta per stare nel frontend: i dati sono protetti dalla RLS).
// NON incollare mai qui la chiave «service_role» né la password del database.
const injected = globalThis.__IH_CONFIG__ ?? {}; // usato dai test end-to-end

export const config = {
  feedUrl: injected.feedUrl ?? 'https://efbbdrjjtebllokjvvxb.supabase.co/functions/v1/feed', // es. https://<REF>.supabase.co/functions/v1/feed
  anonKey: injected.anonKey ?? 'sb_secret_BcyQ7od_QGnU7Y5obsontg_0gEsaWZ0',
};
