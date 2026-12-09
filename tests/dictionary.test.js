import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { toToneMarks, toToneMarksList, toNumeric, pinyinKey } from '../src/lexicon/pinyin.js';
import { parseDictionary, formatDefinition } from '../src/dict/dictionary.js';

describe('pinyin: tono numerico ↔ segni di tono', () => {
  it('posizione del segno: a, e, o; iu/ui sull’ultima; altrimenti l’ultima vocale', () => {
    const cases = {
      hang2: 'háng',
      hao3: 'hǎo',
      xie4: 'xiè',
      gou3: 'gǒu',
      liu2: 'liú',
      dui4: 'duì',
      lv4: 'lǜ',
      nv3: 'nǚ',
      lüe4: 'lüè',
      de5: 'de',
      ma: 'ma',
      er2: 'ér',
      shuang1: 'shuāng',
      zhong1: 'zhōng',
    };
    for (const [num, marks] of Object.entries(cases)) expect(toToneMarks(num), num).toBe(marks);
  });
  it('m, n sillabici e input non valido', () => {
    expect(toToneMarks('m2')).toBe('ḿ');
    expect(toToneMarks('ng3')).toBe('ňg');
    expect(toToneMarks('5.12')).toBe('5.12');
  });
  it('andata e ritorno coincidono su tutte le sillabe usate dal dizionario', () => {
    for (const s of [
      'ni3',
      'hao3',
      'xue2',
      'lv4',
      'nv3',
      'zhuang1',
      'qiu2',
      'hui4',
      'yue4',
      'lve4',
    ]) {
      expect(toNumeric(toToneMarks(s))).toBe(s.replace('lve', 'lve'));
    }
    expect(pinyinKey(toToneMarksList('yin2 hang2'))).toBe('yin2hang2');
  });
});

describe('formatDefinition: rimandi leggibili', () => {
  it('classificatori e rimandi con pinyin', () => {
    expect(formatDefinition('CL:家[jia1],個|个[ge4]')).toBe('Classificatore: 家 (jiā), 个 (gè)');
    expect(formatDefinition('used in 道行[dao4 heng2]')).toBe('used in 道行 (dào héng)');
    expect(formatDefinition('bank')).toBe('bank');
  });
});

describe('parseDictionary', () => {
  const small = parseDictionary(
    '行\thang2\trow\n行\txing2\tto walk\tOK\n银行\tyin2 hang2\tbank\n学\txue2\tto study\n',
  );
  it('indice per parola e per carattere, con tutte le letture', () => {
    expect(small.size).toBe(4);
    expect(small.get('行').map((e) => e.key)).toEqual(['hang2', 'xing2']);
    expect(small.charReadings('行')).toEqual(['hang2', 'xing2']);
    expect(small.get('行')[1].defs).toEqual(['to walk', 'OK']);
    expect(small.get('银行')[0].pinyin).toBe('yín háng');
    expect(small.get('x')).toEqual([]);
    expect(small.maxWordLength).toBe(2);
  });
  it('indice per pinyin, con e senza toni', () => {
    expect(small.byPinyin('yin2hang2')[0].word).toBe('银行');
    expect(small.byPinyin('yin2 hang2')[0].word).toBe('银行');
    expect(small.byPinyinToneless('hang').map((e) => e.word)).toEqual(['行']);
    expect(small.byPinyinToneless('xing3').map((e) => e.word)).toEqual(['行']);
  });
  it('parole che contengono il testo (esempi)', () => {
    expect(small.containing('行').map((e) => e.word)).toEqual(['银行']);
    expect(small.containing('行', 0)).toEqual([]);
  });
});

describe('CC-CEDICT completo (src/dict/cedict.tsv)', () => {
  let dict;
  beforeAll(() => {
    dict = parseDictionary(readFileSync('src/dict/cedict.tsv', 'utf8'));
  });
  it('contiene oltre 100000 voci e le parole delle lezioni di prova', () => {
    expect(dict.size).toBeGreaterThan(100000);
    for (const w of ['你好', '银行', '学习', '中文', '饭店', '咖啡', '谢谢', '喜欢']) {
      expect(dict.get(w).length, w).toBeGreaterThan(0);
    }
  });
  it('polifoni: 行, 长, 还 hanno più letture, tutte con significato', () => {
    expect(dict.charReadings('行')).toEqual(expect.arrayContaining(['hang2', 'xing2']));
    expect(dict.charReadings('长')).toEqual(expect.arrayContaining(['chang2', 'zhang3']));
    expect(dict.charReadings('还')).toEqual(expect.arrayContaining(['hai2', 'huan2']));
    for (const c of ['行', '长', '还'])
      for (const e of dict.get(c)) expect(e.defs.length).toBeGreaterThan(0);
  });
  it('ricerca per pinyin: yin2hang2 trova 银行', () => {
    expect(dict.byPinyin('yin2hang2').map((e) => e.word)).toContain('银行');
    expect(dict.byPinyinToneless('yinhang').map((e) => e.word)).toContain('银行');
  });
  it('esempi d’uso: parole con 银', () => {
    expect(dict.containing('银', 5).length).toBe(5);
  });
});
