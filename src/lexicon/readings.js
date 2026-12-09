// Letture di una parola per il pannello lessicale: tutte quelle del dizionario, la più probabile dal contesto per prima.
import { pinyinKey, toToneMarksList } from './pinyin.js';
import { formatDefinition } from '../dict/dictionary.js';

/**
 * @param dict dizionario (o null se non caricato)
 * @param text parola
 * @param contextSyllables sillabe con segni di tono scelte da annotate() per questa occorrenza
 * @returns {{syllables:string[], pinyin:string, key:string, defs:string[], contextual:boolean, inDict:boolean}[]}
 */
export function readingsFor(dict, text, contextSyllables) {
  const contextKey = pinyinKey(contextSyllables);
  const entries = dict ? dict.get(text) : [];
  const list = entries.map((e) => {
    const syllables = toToneMarksList(e.syllables.join(' '));
    return {
      syllables,
      pinyin: syllables.join(''),
      key: e.key,
      defs: e.defs.map(formatDefinition),
      contextual: e.key === contextKey,
      inDict: true,
    };
  });
  if (!list.some((r) => r.contextual)) {
    // Parola assente (o lettura di contesto assente) dal dizionario: la lettura di contesto resta, senza significato.
    list.push({
      syllables: contextSyllables,
      pinyin: contextSyllables.join(''),
      key: contextKey,
      defs: [],
      contextual: true,
      inDict: false,
    });
  }
  return [...list.filter((r) => r.contextual), ...list.filter((r) => !r.contextual)];
}

/** Per una parola assente dal dizionario: significato dei singoli caratteri («parti»). */
export function partsOf(dict, text, contextSyllables) {
  if (!dict || [...text].length < 2) return [];
  const chars = [...text];
  return chars.map((ch, i) => {
    const key = pinyinKey([contextSyllables[i] ?? '']);
    const entries = dict.get(ch);
    const e = entries.find((x) => x.key === key) ?? entries[0];
    return {
      ch,
      pinyin: contextSyllables[i] ?? '',
      def: e ? formatDefinition(e.defs[0] ?? '') : '',
    };
  });
}

/** Altre frasi della trascrizione che contengono la parola (esempi d'uso nello stesso contenuto). */
export function otherSentences(cues, text, currentId, limit = 3) {
  return cues.filter((c) => c.id !== currentId && c.text.includes(text)).slice(0, limit);
}
