// Funzione serverless `youtube`: ricerca video. Deploy: supabase functions deploy youtube (vedi docs/supabase-setup.md §8).
// La chiave YOUTUBE_API_KEY è un segreto della funzione, mai nel frontend. Logica e test in ../_shared/youtube-core.js.
// @ts-nocheck – script Deno; la logica è JavaScript puro testato con Vitest.
import { handleYouTubeRequest } from '../_shared/youtube-core.js';
import { parseAllowedOrigins } from '../_shared/feed-core.js';

const cache = new Map();
const rate = { max: 20, windowMs: 600_000, hits: new Map() }; // 20 ricerche ogni 10 minuti per indirizzo
const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS')); // + GitHub Pages, Android, sviluppo

Deno.serve((req) =>
  handleYouTubeRequest(req, {
    fetchFn: fetch,
    apiKey: Deno.env.get('YOUTUBE_API_KEY'),
    requireKey: Deno.env.get('APP_PUBLIC_KEY') || undefined, // la chiave pubblica dell'app: filtro minimo contro usi casuali
    allowedOrigins,
    cache,
    cacheTtlMs: 24 * 3600_000, // ogni ricerca costa 100 unità su 10.000 al giorno: le uguali valgono un giorno
    rate,
  }),
);
