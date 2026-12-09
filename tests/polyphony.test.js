import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { parseSubtitles } from '../src/media/subtitles.js';
import { parseDictionary } from '../src/dict/dictionary.js';
import { createAnnotator, intlCut } from '../src/lexicon/annotate.js';
import { loadSegmenter, loadDictionary } from '../src/lexicon/service.js';

const jieba = createRequire(import.meta.url)('jieba-wasm');
const dict = parseDictionary(readFileSync('src/dict/cedict.tsv', 'utf8'));
const annotate = createAnnotator({ cut: (t) => jieba.cut(t, true), dict });

/** Lettura scelta per la parola `word` dentro la frase. */
const readingOf = (sentence, word) => {
  const t = annotate(sentence).find((x) => x.text === word);
  expect(
    t,
    `${word} in ${sentence}: ${annotate(sentence)
      .map((x) => x.text)
      .join('|')}`,
  ).toBeDefined();
  return t.pinyin;
};

describe('segmentazione con jieba + dizionario', () => {
  it('le frasi di prova si separano in parole sensate', () => {
    const words = (s) =>
      annotate(s)
        .filter((x) => x.isWord)
        .map((x) => x.text);
    expect(words('我们去银行，然后去饭店。')).toEqual(['我们', '去', '银行', '然后', '去', '饭店']);
    expect(words('你想喝茶还是咖啡？')).toContain('还是');
    expect(words('我是学生，我学习中文。')).toEqual(['我', '是', '学生', '我', '学习', '中文']);
  });
  it('un pezzo sconosciuto si divide in parole del dizionario (今天天气 → 今天 + 天气)', () => {
    const words = annotate('今天天气很好。')
      .filter((x) => x.isWord)
      .map((x) => x.text);
    expect(words).toEqual(['今天', '天气', '很', '好']);
  });
  it('punteggiatura e spazi non diventano parole e il testo si ricompone', () => {
    const sentence = '你好！我叫 小明。 OK?';
    expect(
      annotate(sentence)
        .map((x) => x.text)
        .join(''),
    ).toBe(sentence);
    for (const t of annotate(sentence).filter((x) => !x.isWord)) expect(t.pinyin).toBe('');
  });
  it('una sillaba per carattere cinese', () => {
    for (const t of annotate('我们去银行，然后去饭店。').filter((x) => x.isWord)) {
      expect(t.syllables.length).toBe([...t.text].length);
    }
  });
});

describe('polifonia: 行, 长, 还 (lettura più probabile dal contesto)', () => {
  it('行: háng in 银行 / hángyè, xíng quando significa «andare, essere ok»', () => {
    expect(readingOf('我们去银行。', '银行')).toBe('yínháng');
    expect(readingOf('他是内行。', '内行')).toBe('nèiháng');
    expect(annotate('这样不行。').find((x) => x.text.includes('行')).pinyin).toMatch(/xíng$/);
    expect(
      annotate('我们公司行业很大。')
        .map((x) => x.pinyin)
        .join(' '),
    ).toContain('háng yè'.replace(' ', ''));
  });
  it('长: cháng = lungo, zhǎng = crescere / capo', () => {
    expect(readingOf('头发很长。', '很')).toBe('hěn');
    expect(annotate('头发很长。').find((x) => x.text.includes('长')).pinyin).toMatch(/cháng$/);
    expect(annotate('他长大了。').find((x) => x.text.includes('长')).pinyin).toMatch(/^zhǎng/);
    expect(annotate('他是校长。').find((x) => x.text.includes('长')).pinyin).toMatch(/zhǎng/);
    expect(annotate('这条路很长。').find((x) => x.text.includes('长')).pinyin).toMatch(/cháng$/);
  });
  it('还: hái = ancora / o, huán = restituire', () => {
    expect(readingOf('你想喝茶还是咖啡？', '还是')).toBe('háishì');
    expect(annotate('我还没吃饭。').find((x) => x.text === '还').pinyin).toBe('hái');
    expect(
      annotate('请还书。')
        .map((x) => x.pinyin)
        .join(' '),
    ).toMatch(/huán/);
    expect(
      annotate('他还款了。')
        .map((x) => x.pinyin)
        .join(' '),
    ).toMatch(/huán/);
  });
  it('anche con lo stesso carattere in due frasi la lettura segue il contesto', () => {
    expect(
      annotate('他长大了。')
        .map((x) => x.pinyin)
        .join(''),
    ).toContain('zhǎng');
    expect(
      annotate('头发很长。')
        .map((x) => x.pinyin)
        .join(''),
    ).toContain('cháng');
  });
  it('toni di dizionario: 不 e 一 non cambiano per sandhi (chiavi uguali a CC-CEDICT)', () => {
    expect(readingOf('不对。', '不')).toBe('bù');
    expect(readingOf('一起去。', '一起')).toBe('yīqǐ');
  });
});

describe('lezione di prova', () => {
  it('ogni parola della trascrizione di prova ha una voce in CC-CEDICT', () => {
    const { cues } = parseSubtitles(readFileSync('demo/lezione.srt', 'utf8'));
    const missing = cues
      .flatMap((c) => annotate(c.text))
      .filter((t) => t.isWord && !dict.has(t.text))
      .map((t) => t.text);
    expect([...new Set(missing)]).toEqual([]);
  });
});

describe('ripiego e caricamento', () => {
  it('senza dizionario né jieba resta una lettura di contesto per ogni carattere', () => {
    const plain = createAnnotator({ cut: intlCut });
    const t = plain('我们去银行。').filter((x) => x.isWord);
    expect(t.map((x) => x.pinyin).join(' ')).toContain('yínháng');
  });
  it('se jieba non si carica si usa Intl.Segmenter e si dichiara il motore', async () => {
    const seg = await loadSegmenter({ importJieba: () => Promise.reject(new Error('rete')) });
    expect(seg.engine).toBe('intl');
    expect(seg.cut('你好').join('')).toBe('你好');
  });
  it('dizionario non raggiungibile: null (l’app continua senza)', async () => {
    expect(await loadDictionary({ fetchFn: () => Promise.reject(new Error('rete')) })).toBeNull();
    expect(await loadDictionary({ fetchFn: async () => ({ ok: false, status: 404 }) })).toBeNull();
    const ok = await loadDictionary({
      fetchFn: async () => ({ ok: true, text: async () => '你\tni3\tyou\n' }),
    });
    expect(ok.get('你')[0].defs).toEqual(['you']);
  });
});
