import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { annotate, toNumeric, pinyinKey, hasChinese } from '../src/lexicon/annotate.js';
import { lookup } from '../src/lexicon/demo-glossary.js';
import { parseSubtitles } from '../src/media/subtitles.js';

const words = (t) => annotate(t).filter((w) => w.isWord);

describe('pinyin con toni', () => {
  it('toNumeric: toni 1–4, tono neutro e ü', () => {
    expect(toNumeric('mā')).toBe('ma1');
    expect(toNumeric('yín')).toBe('yin2');
    expect(toNumeric('wǒ')).toBe('wo3');
    expect(toNumeric('qù')).toBe('qu4');
    expect(toNumeric('de')).toBe('de5');
    expect(toNumeric('lǜ')).toBe('lv4');
    expect(toNumeric('nü')).toBe('nv5');
    expect(toNumeric('Hǎo')).toBe('hao3');
  });
  it('pinyinKey: una cifra di tono per sillaba; 行 háng ≠ 行 xíng', () => {
    expect(pinyinKey(['yín', 'háng'])).toBe('yin2hang2');
    expect(pinyinKey(['háng'])).not.toBe(pinyinKey(['xíng']));
  });
});

describe('annotate', () => {
  it('ogni carattere cinese ha una sillaba con tono; la punteggiatura non è una parola', () => {
    const out = annotate('你好！我叫小明。');
    expect(out.filter((w) => !w.isWord).map((w) => w.text)).toEqual(['！', '。']);
    for (const w of out.filter((x) => x.isWord)) {
      expect(w.syllables).toHaveLength([...w.text].length);
      expect(w.pinyin).toBe(w.syllables.join(''));
      expect(w.syllables.every((s) => /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]|^[a-zü]+$/i.test(s))).toBe(true);
    }
    expect(out.map((w) => w.text).join('')).toBe('你好！我叫小明。'); // nessun carattere perso
  });
  it('polifoni letti dal contesto: 银行 háng, 还是 hái shì, 头发很长 cháng', () => {
    expect(words('银行')[0].syllables).toEqual(['yín', 'háng']);
    expect(words('你想喝茶还是咖啡？').find((w) => w.text === '还是').syllables).toEqual([
      'hái',
      'shì',
    ]);
    expect(words('头发很长').at(-1).syllables).toEqual(['cháng']);
  });
  it('testo misto con latino e cifre: la lettura resta allineata ai caratteri cinesi', () => {
    const out = annotate('我喜欢iPhone手机2号');
    expect(out.map((w) => w.text).join('')).toBe('我喜欢iPhone手机2号');
    const zh = out.filter((w) => w.isWord && hasChinese(w.text));
    expect(zh.map((w) => w.syllables.length)).toEqual(
      zh.map((w) => [...w.text].filter(hasChinese).length),
    );
  });
  it('input vuoto o senza cinese', () => {
    expect(annotate('')).toEqual([]);
    expect(annotate('Hello 123').every((w) => !w.isWord)).toBe(true);
  });
});

describe('lezione di prova: ogni parola ha un significato nel glossario provvisorio', () => {
  const { cues } = parseSubtitles(readFileSync('demo/lezione.srt', 'utf8'));
  it('nessuna parola resta senza glossario', () => {
    const missing = cues
      .flatMap((c) => words(c.text))
      .filter((w) => !lookup(w.text))
      .map((w) => w.text);
    expect([...new Set(missing)]).toEqual([]);
  });
});

describe('lookup', () => {
  it('voce diretta, composizione da parti note, sconosciuto', () => {
    expect(lookup('银行')).toBe('banca');
    expect(lookup('我喜欢')).toBe('io + piacere, amare'); // 我 + 喜欢
    expect(lookup('龘')).toBeNull();
    expect(lookup('我龘')).toBeNull();
  });
});
