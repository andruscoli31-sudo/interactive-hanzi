// Pinyin: conversione tra tono numerico (CC-CEDICT, colonna pinyin_key) e segni di tono (interfaccia). Logica pura.
//  Regola di pinyin_key: sillabe minuscole, tono numerico, ü = v, tono neutro = 5, senza spazi: «yin2hang2».

export const ZH_CHAR = /[㐀-鿿豈-﫿]/;
export const hasChinese = (s) => ZH_CHAR.test(s);

const TONE_MARKS = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 };
const MARK_OF = { 1: '\u0304', 2: '\u0301', 3: '\u030c', 4: '\u0300' };

/** 'yín' → 'yin2', 'lǜ' → 'lv4', 'de' (tono neutro) → 'de5'. */
export function toNumeric(syllable) {
  let tone = 5;
  const base = syllable
    .normalize('NFD')
    .replace(/u\u0308/g, 'v') // ü dopo la scomposizione NFD
    .replace(/[\u0300-\u036f]/g, (m) => {
      if (m in TONE_MARKS) tone = TONE_MARKS[m];
      return '';
    })
    .toLowerCase();
  return `${base}${tone}`;
}

/** Chiave di deduplicazione della lettura: ['yín','háng'] → 'yin2hang2'. */
export const pinyinKey = (syllables) => syllables.map(toNumeric).join('');

/** 'hang2' → 'háng', 'lv4' → 'lǜ', 'de5' → 'de', 'er2' → 'ér'. Se non è una sillaba valida, restituisce l'input. */
export function toToneMarks(numeric) {
  const m = /^([a-z\u00fcv:]+?)([1-5])?$/i.exec(String(numeric).trim());
  if (!m) return numeric;
  const base = m[1].toLowerCase().replace(/u:|v/g, '\u00fc');
  const tone = Number(m[2] ?? 5);
  if (tone === 5) return base;
  // Posizione del segno: a, poi e, poi o; in «iu»/«ui» sull'ultima vocale; altrimenti sull'ultima vocale.
  let i = base.search(/[aeo]/);
  if (i < 0 && /iu|ui/.test(base)) i = base.search(/iu|ui/) + 1;
  if (i < 0) {
    const vowels = [...base.matchAll(/[iu\u00fc]/g)];
    i = vowels.length ? vowels.at(-1).index : base.search(/[mn]/); // m, n, ng sillabici (ḿ, ń, ň)
  }
  if (i < 0) return base;
  return (base.slice(0, i + 1) + MARK_OF[tone] + base.slice(i + 1)).normalize('NFC');
}

/** 'yin2 hang2' → ['yín', 'háng'] */
export const toToneMarksList = (numericPinyin) =>
  String(numericPinyin).trim().split(/\s+/).map(toToneMarks);
