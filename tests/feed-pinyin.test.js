import { describe, it, expect } from 'vitest';
import { createTitlePinyin, tidyPinyin } from '../src/feed/pinyin.js';

describe('pinyin dei titoli del Feed', () => {
  it('toni con i segni e punteggiatura attaccata', async () => {
    const t = createTitlePinyin();
    expect(await t.of('今天天气很好，我们去银行。')).toBe(
      'jīn tiān tiān qì hěn hǎo, wǒ men qù yín háng.'.replace(',', '，').replace('.', '。'),
    );
  });
  it('parti non cinesi restano, spazi normalizzati', async () => {
    const t = createTitlePinyin();
    const p = await t.of('BBC 中文新闻 – 2026年');
    expect(p).toContain('BBC');
    expect(p).toContain('zhōng wén xīn wén');
    expect(p).toContain('2026');
    expect(p).not.toMatch(/\s{2,}/);
  });
  it('un testo senza cinese non ha pinyin e non carica nulla', async () => {
    let loaded = 0;
    const t = createTitlePinyin({
      load: async () => {
        loaded++;
        return { pinyin: () => [] };
      },
    });
    expect(await t.of('Hello world')).toBe('');
    expect(t.peek('Hello')).toBe('');
    expect(loaded).toBe(0);
  });
  it('la libreria si carica una sola volta; peek restituisce il valore già calcolato', async () => {
    let loaded = 0;
    const t = createTitlePinyin({
      load: async () => {
        loaded++;
        return { pinyin: () => ['nǐ', 'hǎo'] };
      },
    });
    expect(t.peek('你好')).toBeNull(); // non ancora pronta
    await Promise.all([t.of('你好'), t.of('你好吗')]);
    expect(loaded).toBe(1);
    expect(t.peek('你好')).toBe('nǐ hǎo');
  });
  it('se la libreria non si carica: niente pinyin, nessun errore', async () => {
    const t = createTitlePinyin({
      load: async () => {
        throw new Error('rete');
      },
    });
    expect(await t.of('你好')).toBe('');
  });
  it('tidyPinyin sistema spazi e punteggiatura', () => {
    expect(tidyPinyin(['nǐ', ' ', '，', 'hǎo', '（', 'a', '）'])).toBe('nǐ， hǎo （a）');
  });
});
