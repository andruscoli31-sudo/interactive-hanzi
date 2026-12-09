// Parole e pinyin per una frase cinese. SOLUZIONE PROVVISORIA della PARTE 4:
//  - separazione in parole: Intl.Segmenter('zh') del browser (qualità media: es. «我是» resta unito);
//  - pinyin con toni: pinyin-pro 3.29.5 (stessa libreria di Hanzi SRS), con le letture dei polifoni dal contesto.
// La PARTE 5 la sostituisce con jieba + CC-CEDICT. L'interfaccia (annotate, pinyinKey) resta la stessa.
import { pinyin } from '../vendor/pinyin-pro/index.mjs';

const ZH_CHAR = /[㐀-鿿豈-﫿]/;
let segmenter = null;

export const hasChinese = (s) => ZH_CHAR.test(s);

function sylls(text) {
  return pinyin(text, { toneType: 'symbol', type: 'array', nonZh: 'removed' });
}

/**
 * @returns {{text:string, isWord:boolean, syllables:string[], pinyin:string}[]}
 * `syllables` ha una sillaba per carattere cinese; `pinyin` è la parola scritta di seguito (yínháng).
 */
export function annotate(text) {
  segmenter ??= new Intl.Segmenter('zh', { granularity: 'word' });
  const segments = [...segmenter.segment(String(text ?? ''))].map((s) => s.segment);
  const all = sylls(text);
  const zhCount = [...text].filter((c) => ZH_CHAR.test(c)).length;
  // Lettura dal contesto dell'intera frase; se il conteggio non torna (casi rari) si legge parola per parola.
  const byContext = all.length === zhCount;
  let next = 0;
  return segments.map((seg) => {
    const chars = [...seg].filter((c) => ZH_CHAR.test(c)).length;
    if (!chars) return { text: seg, isWord: false, syllables: [], pinyin: '' };
    const syllables = byContext ? all.slice(next, next + chars) : sylls(seg);
    next += chars;
    return { text: seg, isWord: true, syllables, pinyin: syllables.join('') };
  });
}

const TONE_MARKS = { '̄': 1, '́': 2, '̌': 3, '̀': 4 };

/** 'yín' → 'yin2', 'lǜ' → 'lv4', 'de' (tono neutro) → 'de5'. */
export function toNumeric(syllable) {
  let tone = 5;
  const base = syllable
    .normalize('NFD')
    .replace(/ü/g, 'v')
    .replace(/[̀-ͯ]/g, (m) => {
      if (m in TONE_MARKS) tone = TONE_MARKS[m];
      return '';
    })
    .toLowerCase();
  return `${base}${tone}`;
}

/** Chiave di deduplicazione della lettura (colonna pinyin_key): ['yín','háng'] → 'yin2hang2'. */
export const pinyinKey = (syllables) => syllables.map(toNumeric).join('');
