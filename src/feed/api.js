// Client della funzione `feed`. Nessun segreto: usa l'indirizzo e la chiave pubblica «anon» di src/config.js.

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
  network: 'Non riesco a raggiungere il servizio dei feed. Controlla la connessione e riprova.',
  unauthorized: 'Il servizio ha rifiutato la richiesta: controlla la chiave nella configurazione.',
  not_a_feed: 'L’indirizzo non è un feed RSS o Atom.',
  unsafe_url: 'Questo indirizzo non è ammesso.',
  bad_request: 'Indirizzo non valido.',
  timeout: 'Il sito non ha risposto in tempo.',
  too_large: 'La risposta del sito è troppo grande.',
  fetch_failed: 'Non riesco a contattare il sito.',
  upstream_status: 'Il sito ha risposto con un errore.',
};

export function createFeedApi({ config, fetchFn = (...a) => fetch(...a) }) {
  const configured = Boolean(config.feedUrl && config.anonKey);

  async function call(params) {
    if (!configured) throw new FeedApiError('not_configured', MESSAGES.not_configured);
    const url = `${config.feedUrl}?${new URLSearchParams(params)}`;
    let res;
    try {
      res = await fetchFn(url, {
        headers: config.anonKey
          ? { authorization: `Bearer ${config.anonKey}`, apikey: config.anonKey }
          : {},
      });
    } catch {
      throw new FeedApiError('network', MESSAGES.network);
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* risposta non JSON */
    }
    if (res.status === 401 || res.status === 403)
      throw new FeedApiError('unauthorized', MESSAGES.unauthorized);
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
  };
}
