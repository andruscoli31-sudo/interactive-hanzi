// Dizionario CC-CEDICT locale (src/dict/cedict.tsv), con indice per parola/carattere e per pinyin. Logica pura.
import { toToneMarks, toToneMarksList } from '../lexicon/pinyin.js';

/** Voce: { word, syllables:['yin2','hang2'], key:'yin2hang2', pinyin:'yín háng', defs:[…] } */
export function parseDictionary(tsv) {
  const byWord = new Map();
  const byKey = new Map();
  let maxLen = 1;
  let size = 0;
  for (const line of tsv.split('\n')) {
    if (!line) continue;
    const [word, pin, ...defs] = line.split('\t');
    if (!word || !pin) continue;
    const syllables = pin.split(' ');
    const entry = {
      word,
      syllables,
      key: syllables.join(''),
      pinyin: toToneMarksList(pin).join(' '),
      defs,
    };
    size++;
    const len = [...word].length;
    if (len > maxLen) maxLen = len;
    const list = byWord.get(word);
    if (list) list.push(entry);
    else byWord.set(word, [entry]);
    const k = byKey.get(entry.key);
    if (k) k.push(entry);
    else byKey.set(entry.key, [entry]);
  }

  let toneless = null;
  let words = null;
  return {
    size,
    maxLen,
    /** Tutte le letture di una parola o di un carattere (vuoto se assente). */
    get: (word) => byWord.get(word) ?? [],
    has: (word) => byWord.has(word),
    /** Letture distinte di un singolo carattere (polifonia): ['hang2','heng2','xing2']. */
    charReadings: (ch) => (byWord.get(ch) ?? []).map((e) => e.key),
    /** Indice per pinyin con tono: 'yin2hang2' → voci. */
    byPinyin: (key) => byKey.get(String(key).toLowerCase().replace(/\s+/g, '')) ?? [],
    /** Indice per pinyin senza tono: 'yinhang' → voci (tutti i toni). */
    byPinyinToneless(key) {
      if (!toneless) {
        toneless = new Map();
        for (const [k, list] of byKey) {
          const t = k.replace(/[1-5]/g, '');
          const cur = toneless.get(t);
          if (cur) cur.push(...list);
          else toneless.set(t, [...list]);
        }
      }
      return (
        toneless.get(
          String(key)
            .toLowerCase()
            .replace(/[\s1-5]/g, ''),
        ) ?? []
      );
    },
    /** Parole che contengono `text` (esempi d'uso), le più corte per prime. */
    containing(text, limit = 5) {
      words ??= [...byWord.keys()];
      return words
        .filter((w) => w !== text && w.includes(text))
        .sort((a, b) => a.length - b.length || a.localeCompare(b))
        .slice(0, limit)
        .map((w) => byWord.get(w)[0]);
    },
    maxWordLength: maxLen,
  };
}

const REF = /([㐀-鿿豈-﫿|]+)\[([A-Za-z0-9: ]+)\]/g;

/** Rende leggibili i rimandi di CC-CEDICT: «CL:家[jia1],個|个[ge4]» → «Classificatore: 家 (jiā), 个 (gè)». */
export function formatDefinition(def) {
  const readable = (s) =>
    s.replace(REF, (_, hanzi, pin) => {
      const simplified = hanzi.includes('|') ? hanzi.split('|')[1] : hanzi;
      return `${simplified} (${pin.split(' ').map(toToneMarks).join(' ')})`;
    });
  if (def.startsWith('CL:')) return `Classificatore: ${readable(def.slice(3)).replace(/,/g, ', ')}`;
  return readable(def);
}
