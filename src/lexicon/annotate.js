// Parole e pinyin per una frase cinese: jieba (segmentazione) + CC-CEDICT (letture) + pinyin-pro (contesto).
//  - cut: funzione di segmentazione (jieba in produzione, Intl.Segmenter come ripiego);
//  - dict: dizionario CC-CEDICT (facoltativo: senza, restano le letture di pinyin-pro).
// Polifonia: per i caratteri con più letture nel dizionario, le parole del dizionario che contengono il carattere
// «votano» la lettura (peso = lunghezza della parola); in assenza di parole, vale la lettura di pinyin-pro dal contesto.
import { pinyin } from '../vendor/pinyin-pro/index.mjs';
import { ZH_CHAR, hasChinese, toNumeric, pinyinKey, toToneMarks } from './pinyin.js';

export { hasChinese, toNumeric, pinyinKey };

let intl = null;
/** Ripiego senza jieba: separazione di parole del browser (qualità media, varia tra browser). */
export function intlCut(text) {
  intl ??= new Intl.Segmenter('zh', { granularity: 'word' });
  return [...intl.segment(String(text ?? ''))].map((s) => s.segment);
}

// Tono di dizionario (senza sandhi: 不 resta bù, 一 resta yī), così le chiavi coincidono con CC-CEDICT.
const baseSyllables = (text) =>
  pinyin(text, { toneType: 'symbol', type: 'array', nonZh: 'removed', toneSandhi: false });

const MAX_SPAN = 4;

export function createAnnotator({ cut = intlCut, dict = null } = {}) {
  /** Divide i pezzi sconosciuti in parole note (massima lunghezza da sinistra). */
  function refine(tokens) {
    if (!dict) return tokens;
    return tokens.flatMap((tok) => {
      const chars = [...tok];
      if (chars.length < 2 || dict.has(tok) || !chars.every((c) => ZH_CHAR.test(c))) return [tok];
      const out = [];
      for (let i = 0; i < chars.length;) {
        let n = Math.min(dict.maxWordLength, chars.length - i);
        while (n > 1 && !dict.has(chars.slice(i, i + n).join(''))) n--;
        out.push(chars.slice(i, i + n).join(''));
        i += n;
      }
      return out;
    });
  }

  return function annotate(text) {
    text = String(text ?? '');
    const tokens = refine(cut(text));
    const chars = [...text];
    const zhIdx = []; // indice del carattere → posizione tra i caratteri cinesi
    chars.forEach((c, i) => {
      if (ZH_CHAR.test(c)) zhIdx[i] = zhIdx.filter((x) => x !== undefined).length;
    });
    const zhCount = zhIdx.filter((x) => x !== undefined).length;
    const all = baseSyllables(text);
    // Se il conteggio non torna (casi rari) si legge parola per parola.
    const base = all.length === zhCount ? all : null;
    const reading = new Array(zhCount); // lettura scelta, con segni di tono
    if (base) base.forEach((s, k) => (reading[k] = s));
    else {
      let k = 0;
      for (const t of tokens) {
        const s = baseSyllables(t);
        for (const x of s) reading[k++] = x;
      }
    }

    if (dict) {
      // Spazio dei voti: ogni carattere polifono, ogni parola del dizionario che lo contiene.
      const tokenSet = new Set(tokens);
      for (let p = 0; p < chars.length; p++) {
        if (zhIdx[p] === undefined || dict.charReadings(chars[p]).length < 2) continue;
        const k = zhIdx[p];
        const votes = new Map([[toNumeric(reading[k]), 1]]); // la lettura di contesto vale 1
        for (let len = 2; len <= MAX_SPAN; len++) {
          for (let s = Math.max(0, p - len + 1); s <= p && s + len <= chars.length; s++) {
            const span = chars.slice(s, s + len);
            if (!span.every((c) => ZH_CHAR.test(c))) continue;
            const word = span.join('');
            const entries = dict.get(word).filter((e) => e.syllables.length === len);
            if (entries.length !== 1) continue; // parola ambigua: non vota
            const reading1 = entries[0].syllables[p - s];
            votes.set(reading1, (votes.get(reading1) ?? 0) + len + (tokenSet.has(word) ? 1 : 0));
          }
        }
        const best = [...votes].sort((a, b) => b[1] - a[1])[0][0];
        if (best !== toNumeric(reading[k])) reading[k] = toToneMarks(best);
      }
    }

    // Composizione dei pezzi: parole con le loro sillabe, punteggiatura e spazi così come sono.
    let pos = 0;
    return tokens.map((tok) => {
      const n = [...tok].filter((c) => ZH_CHAR.test(c)).length;
      pos += [...tok].length;
      if (!n) return { text: tok, isWord: false, syllables: [], pinyin: '' };
      const firstZh = zhIdx[pos - [...tok].length + [...tok].findIndex((c) => ZH_CHAR.test(c))];
      const syllables = reading.slice(firstZh, firstZh + n);
      return { text: tok, isWord: true, syllables, pinyin: syllables.join('') };
    });
  };
}

/** Ripiego sincrono senza dizionario (usato se jieba e CC-CEDICT non sono caricati). */
export const annotate = createAnnotator();
