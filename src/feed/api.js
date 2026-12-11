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
  not_configured: 'Inserisci la chiave pubblica in Impostazioni › Account e sincronizzazione.',
  network: 'Non riesco a raggiungere il servizio. Controlla la connessione e riprova.',
  offline: 'Sei offline: le fonti si aggiungono quando torna la connessione.',
  not_deployed:
    'La funzione dei feed non è ancora pubblicata su Supabase. Vedi Impostazioni › Dettagli da affinare, voce A1.',
  unauthorized:
    'La chiave pubblica non è valida. Controllala in Impostazioni › Account e sincronizzazione, poi salva. Vedi Dettagli da affinare, voce A2.',
  not_a_feed:
    'Questo indirizzo non sembra un feed RSS o Atom. Prova a incollare l’indirizzo del feed, non della pagina.',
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
      // Indirizzo rifiutato (anche http, se privato o su una porta non ammessa): il motivo dato dalla funzione si aggiunge al messaggio.
      const message =
        code === 'unsafe_url' && body?.message
          ? `${MESSAGES.unsafe_url} ${body.message}`
          : (MESSAGES[code] ?? body?.message ?? MESSAGES.fetch_failed);
      throw new FeedApiError(code, message, body?.feeds ?? []);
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
