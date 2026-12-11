// Client della funzione `feed`. Nessun segreto: usa l'indirizzo e la chiave pubblica «anon» di src/config.js.
import { functionHeaders } from '../config-store.js';

export class FeedApiError extends Error {
  constructor(code, message, feeds = []) {
    super(message);
    this.code = code;
    this.feeds = feeds;
  }
}

const MESSAGES = {
  not_configured:
    'Manca la chiave pubblica del progetto: inseriscila in Impostazioni › Account e sincronizzazione (vedi docs/supabase-setup.md).',
  network:
    'Non riesco a raggiungere il servizio dei feed. Se la connessione funziona, la funzione `feed` su Supabase potrebbe non essere pubblicata o rifiutare questa app: vedi docs/supabase-setup.md §7.',
  offline: 'Sei offline: le fonti si aggiungono quando torna la connessione.',
  not_deployed:
    'Il servizio dei feed non è pubblicato su Supabase: serve `supabase functions deploy feed` (docs/supabase-setup.md §7).',
  unauthorized:
    'Il servizio dei feed ha rifiutato la chiave pubblica. Controllala in Impostazioni › Account e sincronizzazione; con una chiave «sb_publishable_…» la funzione va pubblicata senza verifica JWT (docs/supabase-setup.md §7).',
  not_a_feed: 'L’indirizzo non è un feed RSS o Atom.',
  unsafe_url: 'Questo indirizzo non è ammesso.',
  bad_request: 'Indirizzo non valido.',
  timeout: 'Il sito non ha risposto in tempo.',
  too_large: 'La risposta del sito è troppo grande.',
  fetch_failed: 'Non riesco a contattare il sito.',
  upstream_status: 'Il sito ha risposto con un errore.',
};

export function createFeedApi({
  config,
  fetchFn = (...a) => fetch(...a),
  isOnline = () => globalThis.navigator?.onLine !== false,
}) {
  const configured = Boolean(config.feedUrl && config.anonKey);

  async function call(params) {
    if (!configured) throw new FeedApiError('not_configured', MESSAGES.not_configured);
    const url = `${config.feedUrl}?${new URLSearchParams(params)}`;
    let res;
    try {
      res = await fetchFn(url, { headers: functionHeaders(config.anonKey) });
    } catch {
      throw isOnline()
        ? new FeedApiError('network', MESSAGES.network)
        : new FeedApiError('offline', MESSAGES.offline);
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* risposta non JSON */
    }
    if (res.status === 401 || res.status === 403)
      throw new FeedApiError('unauthorized', MESSAGES.unauthorized);
    if (res.status === 404 && !body?.error)
      throw new FeedApiError('not_deployed', MESSAGES.not_deployed); // il gateway: funzione inesistente
    if (!res.ok || !body?.ok) {
      const code = body?.error ?? 'fetch_failed';
      throw new FeedApiError(
        code,
        MESSAGES[code] ?? body?.message ?? MESSAGES.fetch_failed,
        body?.feeds ?? [],
      );
    }
    return body;
  }

  return {
    configured,
    /** Anteprima o aggiornamento di un feed RSS/Atom → { feed, items } */
    feed: (url, type) => call({ url, mode: 'feed', ...(type ? { type } : {}) }),
    /** Titolo ed estratto di una pagina → { page } */
    page: (url, type) => call({ url, mode: 'page', ...(type ? { type } : {}) }),
    /** Testo dell'articolo (se il sito lo permette) → { article:{paragraphs,truncated}|null, reason?, title, site } */
    article: (url) => call({ url, mode: 'article' }),
  };
}
