// Pinyin: conversione tra tono numerico (CC-CEDICT) e segni di tono. Regola: ü = v, tono neutro = 5. Logica pura.
export const ZH = /[㐀-鿿豈-﫿]/;
export const hasZh = (s: string): boolean => ZH.test(s);

const TONE: Record<string, number> = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 };
const MARK: Record<number, string> = { 1: '\u0304', 2: '\u0301', 3: '\u030c', 4: '\u0300' };

/** 'yín' → 'yin2', 'lǜ' → 'lv4', 'de' → 'de5'. */
export function toNumeric(syllable: string): string {
  let tone = 5;
  const base = syllable
    .normalize('NFD')
    .replace(/u\u0308/g, 'v')
    .replace(/u([\u0300\u0301\u0304\u030c])\u0308/g, 'v$1')
    .replace(/[\u0300-\u036f]/g, (m) => {
      if (m in TONE) tone = TONE[m];
      return '';
    })
    .toLowerCase();
  return `${base}${tone}`;
}

/** 'hang2' → 'háng', 'lv4' → 'lǜ', 'de5' → 'de'. */
export function toMarks(numeric: string): string {
  const m = /^([a-zü:]+?)([1-5])?$/i.exec(numeric.trim());
  if (!m) return numeric;
  const base = m[1].toLowerCase().replace(/u:|v/g, 'ü');
  const tone = Number(m[2] ?? 5);
  if (tone === 5) return base;
  let i = base.search(/a/);
  if (i < 0) i = base.search(/e/);
  if (i < 0) i = base.search(/o/);
  if (i < 0) {
    const v = [...base.matchAll(/[iuü]/g)];
    i = v.length ? (v.at(-1)!.index ?? 0) : base.search(/[mn]/);
  }
  if (i < 0) return base;
  return (base.slice(0, i + 1) + MARK[tone] + base.slice(i + 1)).normalize('NFC');
}

export const toMarksList = (numeric: string): string[] =>
  numeric.trim().split(/\s+/).filter(Boolean).map(toMarks);
export const pinyinKey = (syllables: readonly string[]): string =>
  syllables.map(toNumeric).join('');
/** Tono (1-5) di una sillaba con i segni. */
export const toneOf = (syllable: string): number => Number(toNumeric(syllable).slice(-1));
/** Lettere senza toni né spazi, per la ricerca. */
export const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
