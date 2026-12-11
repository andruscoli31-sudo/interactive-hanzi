// Pinyin dei titoli e degli estratti nelle card del Feed. pinyin-pro si carica solo quando serve (dopo il primo disegno):
// le card compaiono subito e la riga di pinyin si riempie subito dopo. Test: tests/feed-pinyin.test.js.

const HAS_ZH = /[㐀-鿿豈-﫿]/;

/** Normalizza l'output di pinyin-pro: spazi singoli, nessuno spazio prima della punteggiatura. */
export function tidyPinyin(parts) {
  return parts
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([，。！？、；：）」』,.!?;:)])/g, '$1')
    .replace(/([（「『(])\s+/g, '$1')
    .trim();
}

export function createTitlePinyin({ load = () => import('../vendor/pinyin-pro/index.mjs') } = {}) {
  let lib = null;
  let loading = null;
  const cache = new Map();
  const compute = (text) =>
    tidyPinyin(lib.pinyin(text, { toneType: 'symbol', type: 'array', nonZh: 'consecutive' }));
  return {
    /** Subito, se la libreria è già caricata e il testo già calcolato; altrimenti null. */
    peek(text) {
      if (!HAS_ZH.test(text ?? '')) return '';
      if (cache.has(text)) return cache.get(text);
      if (!lib) return null;
      const v = compute(text);
      cache.set(text, v);
      return v;
    },
    /** Carica la libreria (una volta) e restituisce il pinyin; '' per i testi senza cinese; '' se il caricamento fallisce. */
    async of(text) {
      if (!HAS_ZH.test(text ?? '')) return '';
      if (!lib) {
        loading ??= load()
          .then((m) => (lib = m))
          .catch(() => null);
        await loading;
        if (!lib) return '';
      }
      return this.peek(text) ?? '';
    },
  };
}
