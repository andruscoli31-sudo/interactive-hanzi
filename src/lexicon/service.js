// Caricamento su richiesta di segmentatore (jieba, WebAssembly ~4 MB) e dizionario (CC-CEDICT, ~3,4 MB compressi).
// Se uno dei due non si carica l'app continua con quello che c'è (Intl.Segmenter / pinyin-pro) e lo segnala.
import { createAnnotator, intlCut } from './annotate.js';
import { parseDictionary } from '../dict/dictionary.js';

export async function loadSegmenter({
  importJieba = () => import('../vendor/jieba-wasm/jieba_rs_wasm.js'),
} = {}) {
  try {
    const mod = await importJieba();
    await mod.default?.();
    return { cut: (text) => mod.cut(text, true), engine: 'jieba' };
  } catch {
    return { cut: intlCut, engine: 'intl' };
  }
}

export async function loadDictionary({
  fetchFn = (u) => fetch(u),
  url = new URL('../dict/cedict.tsv', import.meta.url),
} = {}) {
  try {
    const res = await fetchFn(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseDictionary(await res.text());
  } catch {
    return null;
  }
}

let cached = null;
/** @returns {Promise<{annotate:Function, dict:object|null, engine:'jieba'|'intl'}>} una sola volta per sessione */
export function loadLexicon(options = {}) {
  cached ??= Promise.all([
    loadSegmenter(options.segmenter),
    loadDictionary(options.dictionary),
  ]).then(([seg, dict]) => ({
    annotate: createAnnotator({ cut: seg.cut, dict }),
    dict,
    engine: seg.engine,
  }));
  return cached;
}
export const resetLexiconCache = () => (cached = null);
