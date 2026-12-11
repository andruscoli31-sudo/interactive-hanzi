// Testo di un articolo da leggere nell'app: frasi, cache sul dispositivo e ripiego sull'estratto.
// Logica senza DOM (testata in tests/feed-article.test.js). Il testo arriva dalla funzione `feed` (mode=article) solo se il sito
// lo permette; resta in una cache locale a tempo (non entra nello schema condiviso né nei dati sincronizzati).

export const ARTICLE_CACHE_KEY = 'ih.articles';
export const ARTICLE_TTL_MS = 24 * 3600 * 1000;
export const ARTICLE_CACHE_MAX = 20;

const SENTENCE_END = /([。！？!?；;…]+["”’」』）)]*)/u;

/** Spezza un paragrafo in frasi: dopo 。！？；… (con le virgolette di chiusura). Il resto senza punteggiatura è una frase. */
export function splitSentences(paragraph) {
  const parts = String(paragraph ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(SENTENCE_END);
  const out = [];
  for (let i = 0; i < parts.length; i += 2) {
    const s = `${parts[i] ?? ''}${parts[i + 1] ?? ''}`.trim();
    if (s) out.push(s);
  }
  return out;
}

/** Frasi di tutto l'articolo come «cue» senza tempo (start null): stessa forma usata dal lettore e dal pannello della parola. */
export function articleCues(paragraphs) {
  const cues = [];
  paragraphs.forEach((p, pi) => {
    splitSentences(p).forEach((text, si) => {
      cues.push({
        id: `p${pi}s${si}`,
        text,
        start: null,
        end: null,
        translation: null,
        paragraph: pi,
      });
    });
  });
  return cues;
}

/** Testo di una selezione: dal contenuto clonato si tolgono i pinyin (sono decorativi) e si compatta. */
export function cleanSelectionText(fragment) {
  const box = fragment.ownerDocument.createElement('div');
  box.append(fragment);
  box.querySelectorAll('.word-py, [data-skip-copy]').forEach((n) => n.remove());
  return box.textContent.replace(/\s+/g, ' ').trim();
}

const MESSAGES = {
  not_allowed:
    'Il sito non consente di riprodurre il testo nell’app: leggi l’estratto qui e il resto sul sito.',
  no_text:
    'Non sono riuscito a ricavare il testo di questa pagina: leggi l’estratto qui e il resto sul sito.',
  error: 'Non riesco a caricare il testo ora.',
};

function readCache(storage) {
  try {
    const o = JSON.parse(storage?.getItem(ARTICLE_CACHE_KEY) ?? 'null');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}
function writeCache(storage, cache, now) {
  const keys = Object.keys(cache)
    .filter((k) => now - cache[k].at < ARTICLE_TTL_MS)
    .sort((a, b) => cache[b].at - cache[a].at)
    .slice(0, ARTICLE_CACHE_MAX);
  const kept = Object.fromEntries(keys.map((k) => [k, cache[k]]));
  try {
    storage?.setItem(ARTICLE_CACHE_KEY, JSON.stringify(kept));
  } catch {
    // archiviazione piena o non disponibile: si legge senza cache
  }
}

/**
 * Carica il testo di un articolo.
 * @returns {Promise<{status:'ok', paragraphs:string[], truncated:boolean, cached:boolean}
 *   | {status:'fallback', reason:'not_allowed'|'no_text'|'error', message:string, retry:boolean}>}
 */
export async function loadArticle({ api, url, storage = null, now = Date.now() }) {
  const cache = readCache(storage);
  const hit = cache[url];
  if (hit && now - hit.at < ARTICLE_TTL_MS && Array.isArray(hit.paragraphs)) {
    return {
      status: 'ok',
      paragraphs: hit.paragraphs,
      truncated: Boolean(hit.truncated),
      cached: true,
    };
  }
  try {
    const body = await api.article(url);
    if (body.article?.paragraphs?.length) {
      cache[url] = {
        at: now,
        paragraphs: body.article.paragraphs,
        truncated: Boolean(body.article.truncated),
      };
      writeCache(storage, cache, now);
      return {
        status: 'ok',
        paragraphs: body.article.paragraphs,
        truncated: Boolean(body.article.truncated),
        cached: false,
      };
    }
    const reason = body.reason === 'not_allowed' ? 'not_allowed' : 'no_text';
    return { status: 'fallback', reason, message: MESSAGES[reason], retry: false };
  } catch (e) {
    return {
      status: 'fallback',
      reason: 'error',
      message: e?.message || MESSAGES.error,
      retry: true,
    };
  }
}
