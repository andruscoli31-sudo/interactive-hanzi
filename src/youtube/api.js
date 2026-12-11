// Client della funzione `youtube` (ricerca). Nessuna chiave di YouTube qui: sta solo sul server.
import { functionHeaders } from '../config-store.js';
const MESSAGES = {
  not_configured:
    'La ricerca YouTube non è ancora attivata sul server (vedi docs/supabase-setup.md §8).',
  network: 'Non riesco a raggiungere il servizio di ricerca. Controlla la connessione e riprova.',
  offline: 'Sei offline: la ricerca su YouTube richiede la rete.',
  unauthorized:
    'Il servizio ha rifiutato la richiesta: controlla la chiave pubblica in Impostazioni.',
  no_key:
    'Manca la chiave pubblica del progetto: inseriscila in Impostazioni › Account e sincronizzazione.',
  quota: 'Il limite giornaliero delle ricerche YouTube è esaurito: riprova domani.',
  rate: 'Troppe ricerche in poco tempo: attendi qualche minuto.',
};

export class YouTubeApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function createYouTubeApi({
  config,
  fetchFn = (...a) => fetch(...a),
  isOnline = () => true,
}) {
  const url =
    config.youtubeUrl ||
    (config.supabaseUrl ? `${config.supabaseUrl.replace(/\/+$/, '')}/functions/v1/youtube` : '');
  const available = Boolean(url && config.anonKey);
  return {
    available,
    reason: () => (!url ? MESSAGES.not_configured : !config.anonKey ? MESSAGES.no_key : ''),
    /** @returns {Promise<Array<{id,title,channel,published_at,duration_sec,live,excerpt}>>} */
    async search(q, { duration } = {}) {
      const query = String(q ?? '').trim();
      if (!query) throw new YouTubeApiError('bad_request', 'Scrivi cosa cercare.');
      if (!url) throw new YouTubeApiError('not_configured', MESSAGES.not_configured);
      if (!config.anonKey) throw new YouTubeApiError('no_key', MESSAGES.no_key);
      if (!isOnline()) throw new YouTubeApiError('offline', MESSAGES.offline);
      let res;
      try {
        res = await fetchFn(
          `${url}?${new URLSearchParams({ q: query, ...(duration ? { duration } : {}) })}`,
          {
            headers: functionHeaders(config.anonKey),
          },
        );
      } catch {
        throw new YouTubeApiError('network', MESSAGES.network);
      }
      const body = await res.json().catch(() => null);
      if (res.status === 401 || (res.status === 403 && !body?.error))
        throw new YouTubeApiError('unauthorized', MESSAGES.unauthorized);
      if (!res.ok || !body?.ok)
        throw new YouTubeApiError(
          body?.error ?? 'upstream',
          MESSAGES[body?.error] ?? body?.message ?? 'Ricerca non riuscita.',
        );
      return body.results;
    },
  };
}

export const formatDuration = (sec) => {
  if (sec == null) return 'in diretta';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
};
