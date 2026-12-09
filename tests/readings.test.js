import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseDictionary } from '../src/dict/dictionary.js';
import { readingsFor, partsOf, otherSentences } from '../src/lexicon/readings.js';

const dict = parseDictionary(readFileSync('src/dict/cedict.tsv', 'utf8'));

describe('letture per il pannello', () => {
  it('行 in contesto «xíng»: tutte le letture, quella del contesto per prima', () => {
    const r = readingsFor(dict, '行', ['xíng']);
    expect(r.map((x) => x.key)).toEqual(['xing2', 'hang2', 'heng2']);
    expect(r[0]).toMatchObject({ contextual: true, inDict: true, pinyin: 'xíng' });
    expect(r.slice(1).every((x) => !x.contextual && x.defs.length > 0)).toBe(true);
  });
  it('行 in contesto «háng»: háng per prima', () => {
    expect(readingsFor(dict, '行', ['háng']).map((x) => x.key)[0]).toBe('hang2');
  });
  it('长 e 还: letture multiple, contesto in testa', () => {
    expect(readingsFor(dict, '长', ['zhǎng'])[0].key).toBe('zhang3');
    expect(readingsFor(dict, '长', ['cháng'])[0].key).toBe('chang2');
    expect(readingsFor(dict, '还', ['huán'])[0].key).toBe('huan2');
    expect(readingsFor(dict, '还', ['hái']).map((x) => x.key)).toEqual(
      expect.arrayContaining(['hai2', 'huan2']),
    );
  });
  it('parola con una sola lettura: una voce, con significato leggibile', () => {
    const r = readingsFor(dict, '银行', ['yín', 'háng']);
    expect(r).toHaveLength(1);
    expect(r[0].defs[0]).toBe('bank');
    expect(r[0].defs.join(' ')).toContain('Classificatore: 家 (jiā), 个 (gè)');
  });
  it('parola assente: lettura di contesto senza significato; nessun dizionario: idem', () => {
    const missing = readingsFor(dict, '龘龘', ['dá', 'dá']);
    expect(missing).toEqual([
      expect.objectContaining({ inDict: false, defs: [], contextual: true }),
    ]);
    expect(readingsFor(null, '你好', ['nǐ', 'hǎo'])[0]).toMatchObject({
      inDict: false,
      key: 'ni3hao3',
    });
  });
  it('lettura di contesto assente dal dizionario: resta in testa, le altre seguono', () => {
    const r = readingsFor(dict, '行', ['xìng']);
    expect(r[0]).toMatchObject({ inDict: false, key: 'xing4', contextual: true });
    expect(r.length).toBeGreaterThan(1);
  });
  it('parti di una parola sconosciuta', () => {
    const p = partsOf(dict, '龘银行', ['dá', 'yín', 'háng']);
    expect(p).toHaveLength(3);
    expect(p[2]).toMatchObject({ ch: '行', pinyin: 'háng' });
    expect(p[2].def).toMatch(/row|line/);
    expect(partsOf(dict, '好', ['hǎo'])).toEqual([]);
  });
  it('altre frasi dello stesso contenuto', () => {
    const cues = [
      { id: 's0', text: '我去银行' },
      { id: 's1', text: '银行很大' },
      { id: 's2', text: '你好' },
      { id: 's3', text: '银行在哪' },
    ];
    expect(otherSentences(cues, '银行', 's1').map((c) => c.id)).toEqual(['s0', 's3']);
    expect(otherSentences(cues, '银行', 's1', 1)).toHaveLength(1);
  });
});
