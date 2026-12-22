// Dalla frase alle parole con pinyin: jieba (o Intl.Segmenter) divide, CC-CEDICT e pinyin-pro scelgono la lettura.
import { pinyin } from 'pinyin-pro';
import type { Dizionario } from './dizionario.ts';
import { ZH, toMarks, toNumeric } from './pinyin.ts';

export interface Parola {
  t: string;
  /** Sillabe con i segni di tono; vuoto per punteggiatura e lettere latine. */
  p: string[];
}
export type Taglio = (text: string) => string[];
export type Annota = (text: string) => Parola[];

let intl: Intl.Segmenter | null = null;
export const taglioIntl: Taglio = (text) => {
  intl ??= new Intl.Segmenter('zh', { granularity: 'word' });
  return [...intl.segment(text)].map((s) => s.segment);
};

const base = (text: string): string[] =>
  pinyin(text, { toneType: 'symbol', type: 'array', nonZh: 'removed', toneSandhi: false });

export function creaAnnota(cut: Taglio = taglioIntl, dict: Dizionario | null = null): Annota {
  const refine = (tokens: string[]): string[] => {
    if (!dict) return tokens;
    return tokens.flatMap((tok) => {
      const c = [...tok];
      if (c.length < 2 || dict.has(tok) || !c.every((x) => ZH.test(x))) return [tok];
      const out: string[] = [];
      for (let i = 0; i < c.length; ) {
        let n = Math.min(dict.maxLen, c.length - i);
        while (n > 1 && !dict.has(c.slice(i, i + n).join(''))) n--;
        out.push(c.slice(i, i + n).join(''));
        i += n;
      }
      return out;
    });
  };
  return (input) => {
    const text = String(input ?? '');
    const tokens = refine(cut(text));
    const chars = [...text];
    const zh: number[] = [];
    let count = 0;
    chars.forEach((c, i) => {
      zh[i] = ZH.test(c) ? count++ : -1;
    });
    const all = base(text);
    const reading = all.length === count ? all : tokens.flatMap((t) => base(t));
    if (dict) {
      const set = new Set(tokens);
      for (let p = 0; p < chars.length; p++) {
        if (zh[p] < 0 || dict.get(chars[p]).length < 2) continue;
        const k = zh[p];
        const votes = new Map<string, number>([[toNumeric(reading[k] ?? ''), 1]]);
        for (let len = 2; len <= 4; len++) {
          for (let s = Math.max(0, p - len + 1); s <= p && s + len <= chars.length; s++) {
            const word = chars.slice(s, s + len).join('');
            const e = dict.get(word).filter((x) => x.syllables.length === len);
            if (e.length !== 1) continue;
            const r = e[0].syllables[p - s].toLowerCase().replace('u:', 'v');
            votes.set(r, (votes.get(r) ?? 0) + len + (set.has(word) ? 1 : 0));
          }
        }
        const best = [...votes].sort((a, b) => b[1] - a[1])[0][0];
        if (best !== toNumeric(reading[k] ?? '')) reading[k] = toMarks(best);
      }
    }
    let k = 0;
    return tokens.map((t) => {
      const n = [...t].filter((c) => ZH.test(c)).length;
      const p = reading.slice(k, k + n);
      k += n;
      return { t, p };
    });
  };
}
