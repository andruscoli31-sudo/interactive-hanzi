// Miniature delle card. Solo indirizzi di immagini: l'app non le scarica né le salva, le mostra dal sito di origine.
// - Video YouTube: copertina pubblica dall'ID (nessuna chiave).
// - Voci con immagine nel feed: usata così com'è (media.image, scelta dalla funzione `feed`).
// - Altre card: l'immagine della pagina (og:image…) si chiede alla funzione `feed` (mode=page) solo per le card che
//   compaiono sullo schermo, poche alla volta, e si ricorda sul dispositivo (7 giorni; 1 giorno se la pagina non ne ha).
// Senza immagine resta il segnaposto colorato per tipologia. Test: tests/feed-thumbs.test.js.
import { videoIdFromUrl } from '../youtube/content.js';

export const THUMB_CACHE_KEY = 'ih.thumbs';
export const THUMB_TTL_MS = 7 * 24 * 3600 * 1000;
export const THUMB_NONE_TTL_MS = 24 * 3600 * 1000;
export const THUMB_CACHE_MAX = 300;
export const THUMB_CONCURRENCY = 3;

export const youtubeThumb = (videoId) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

/** Immagine già nota di un elemento del Feed (senza rete): quella del feed, o la copertina YouTube. */
export function knownThumb(item) {
  const image = item.media?.image ?? item.media?.thumbnail ?? null;
  if (image) return image;
  const vid = videoIdFromUrl(item.url);
  return vid ? youtubeThumb(vid) : null;
}

/** Una card ha bisogno dell'immagine della pagina solo se non ne ha una e ha un indirizzo web. */
export const needsImage = (card) => !card.thumb && /^https?:\/\//i.test(card.url ?? '');

const safeImage = (u) =>
  typeof u === 'string' && /^https?:\/\//i.test(u) && u.length <= 2000 ? u : null;

export function createThumbLoader({
  api,
  storage = null,
  now = () => Date.now(),
  concurrency = THUMB_CONCURRENCY,
}) {
  let cache = null;
  const read = () => {
    if (cache) return cache;
    try {
      const o = JSON.parse(storage?.getItem(THUMB_CACHE_KEY) ?? 'null');
      cache = o && typeof o === 'object' ? o : {};
    } catch {
      cache = {};
    }
    return cache;
  };
  const write = () => {
    const c = read();
    const t = now();
    const keys = Object.keys(c)
      .filter((k) => t - c[k].at < (c[k].image ? THUMB_TTL_MS : THUMB_NONE_TTL_MS))
      .sort((a, b) => c[b].at - c[a].at)
      .slice(0, THUMB_CACHE_MAX);
    cache = Object.fromEntries(keys.map((k) => [k, c[k]]));
    try {
      storage?.setItem(THUMB_CACHE_KEY, JSON.stringify(cache));
    } catch {
      // archiviazione piena: si va avanti senza cache
    }
  };
  const fresh = (e) => e && now() - e.at < (e.image ? THUMB_TTL_MS : THUMB_NONE_TTL_MS);

  const inflight = new Map();
  const queue = [];
  let running = 0;
  const failedAt = new Map(); // errori di rete: non si riprova subito (solo in memoria)

  function pump() {
    while (running < concurrency && queue.length) {
      const job = queue.shift();
      running++;
      api
        .page(job.url)
        .then((body) => {
          const image = safeImage(body?.page?.image);
          read()[job.url] = { image, at: now() };
          write();
          job.resolve(image);
        })
        .catch(() => {
          failedAt.set(job.url, now());
          job.resolve(null);
        })
        .finally(() => {
          running--;
          inflight.delete(job.url);
          pump();
        });
    }
  }

  return {
    /** Valore già in cache: indirizzo, null (la pagina non ha immagine) o undefined (non si sa). */
    peek(url) {
      const e = read()[url];
      return fresh(e) ? e.image : undefined;
    },
    /** Immagine della pagina (indirizzo o null). Non chiama la rete se in cache, se già richiesta o se l'API non è configurata. */
    load(url) {
      const hit = this.peek(url);
      if (hit !== undefined) return Promise.resolve(hit);
      if (!api?.configured) return Promise.resolve(null);
      if (now() - (failedAt.get(url) ?? -Infinity) < 600_000) return Promise.resolve(null);
      if (inflight.has(url)) return inflight.get(url).promise;
      const job = { url };
      job.promise = new Promise((resolve) => (job.resolve = resolve));
      inflight.set(url, job);
      queue.push(job);
      pump();
      return job.promise;
    },
  };
}
