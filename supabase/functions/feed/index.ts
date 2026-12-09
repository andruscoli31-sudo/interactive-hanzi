// Funzione serverless `feed`: legge un feed RSS/Atom o una pagina web e restituisce elementi normalizzati.
// Deploy: supabase functions deploy feed   (vedi docs/supabase-setup.md). Logica e test in ../_shared/feed-core.js.
// @ts-nocheck – script Deno; la logica è JavaScript puro testato con Vitest.
import { XMLParser } from 'npm:fast-xml-parser@4';
import { handleRequest } from '../_shared/feed-core.js';

const cache = new Map(); // cache per istanza (5 minuti): evita richieste ripetute ai siti
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

Deno.serve((req) => handleRequest(req, { fetchFn: fetch, XMLParser, allowedOrigins, cache }));
