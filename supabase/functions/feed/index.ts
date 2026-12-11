// Funzione serverless `feed`: legge un feed RSS/Atom o una pagina web e restituisce elementi normalizzati.
// Deploy: supabase functions deploy feed   (verify_jwt = false in supabase/config.toml: le chiavi publishable
// `sb_publishable_…` non sono JWT e la verifica automatica le rifiuterebbe con 401 «Invalid JWT»).
// Vedi docs/supabase-setup.md §7. Logica e test in ../_shared/feed-core.js.
// @ts-nocheck – script Deno; la logica è JavaScript puro testato con Vitest.
import { XMLParser } from 'npm:fast-xml-parser@4';
import { handleRequest, parseAllowedOrigins } from '../_shared/feed-core.js';

const cache = new Map(); // cache per istanza (5 minuti): evita richieste ripetute ai siti
const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS')); // + GitHub Pages, Android, sviluppo

Deno.serve((req) =>
  handleRequest(req, {
    fetchFn: fetch,
    XMLParser,
    allowedOrigins,
    cache,
    requireKey: Deno.env.get('APP_PUBLIC_KEY') || undefined, // la chiave pubblica dell'app: filtro minimo contro usi casuali
  }),
);
