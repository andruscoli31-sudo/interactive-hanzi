import { describe, it, expect } from 'vitest';
import { createRepo } from '../src/library/repo.js';
import { importHanzi, splitPinyin, fetchHanziPayload } from '../src/sync/hanzi-import.js';

const store = () => {
  const d = {};
  return { getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const D = {
  cards: [
    {
      id: 'c1',
      zh: '银行',
      py: 'yín háng',
      it: 'banca',
      cats: ['luoghi'],
      ex: '我去银行。',
      added: 1700000000000,
    },
    { id: 'c2', zh: '饭店', py: 'fàndiàn', it: 'ristorante' },
    { id: 'c3', zh: '西安', py: "xī'ān", it: 'Xi’an' },
  ],
  dict: [
    { id: 'd1', zh: '银行', py: 'yín háng', it: 'istituto di credito', pos: 'n', u: 1700000005000 },
    { id: 'd2', zh: '再见' }, // bozza
    { id: 'd3', zh: '谢谢', py: 'xièxie', it: '' }, // bozza (senza significato)
    { id: 'd4', zh: '旧', py: 'jiù', it: 'vecchio' },
  ],
  del: { d4: 1 },
};

describe('separazione del pinyin', () => {
  it('gestisce spazi, apostrofi e sillabe attaccate', () => {
    expect(splitPinyin('yín háng')).toEqual(['yín', 'háng']);
    expect(splitPinyin('fàndiàn')).toEqual(['fàn', 'diàn']);
    expect(splitPinyin("xī'ān")).toEqual(['xī', 'ān']);
    expect(splitPinyin('xièxie')).toEqual(['xiè', 'xie']);
    expect(splitPinyin('')).toEqual([]);
  });
});

describe('importazione da Hanzi SRS', () => {
  it('unisce carta e voce di dizionario in una sola parola e conserva i legami', () => {
    const repo = createRepo(store());
    const s = importHanzi(repo, D, 1800000000000);
    const items = repo.data.lexical_items;
    expect(items.map((i) => i.characters).sort()).toEqual(['饭店', '西安', '银行'].sort());
    const bank = items.find((i) => i.characters === '银行');
    expect(bank).toMatchObject({
      legacy_card_id: 'c1',
      legacy_dict_id: 'd1',
      pinyin_key: 'yin2hang2',
      meaning: 'banca',
    });
    expect(bank.extra.hanzi).toMatchObject({ cats: ['luoghi'], ex: '我去银行。', pos: 'n' });
    expect(s.words).toBe(3);
    expect(s.linked).toBe(1);
    expect(s.drafts).toBe(2);
  });
  it('le voci incomplete diventano bozze; le eliminate in Hanzi restano fuori', () => {
    const repo = createRepo(store());
    importHanzi(repo, D);
    expect(repo.data.drafts.map((x) => [x.text, x.legacy_id]).sort()).toEqual([
      ['再见', 'd2'],
      ['谢谢', 'd3'],
    ]);
    expect(repo.data.lexical_items.some((i) => i.characters === '旧')).toBe(false);
  });
  it('è idempotente: due importazioni non creano doppioni né modifiche inutili', () => {
    const repo = createRepo(store());
    importHanzi(repo, D, 1);
    const before = JSON.stringify(repo.data);
    const s = importHanzi(repo, D, 999);
    expect(s.words).toBe(0);
    expect(s.drafts).toBe(0);
    expect(repo.data.lexical_items).toHaveLength(3);
    expect(repo.data.drafts).toHaveLength(2);
    expect(JSON.stringify(repo.data)).toBe(before);
  });
  it('riconosce una parola già salvata dall’app e le collega la carta', () => {
    const repo = createRepo(store());
    importHanzi(repo, { cards: [{ id: 'c9', zh: '饭店', py: 'fàn diàn', it: 'hotel' }] });
    const item = repo.data.lexical_items[0];
    expect(item.legacy_card_id).toBe('c9');
    expect(repo.data.lexical_items).toHaveLength(1);
  });
  it('dati vuoti o malformati non rompono nulla', () => {
    const repo = createRepo(store());
    expect(importHanzi(repo, null)).toMatchObject({ words: 0, drafts: 0 });
    expect(importHanzi(repo, { cards: [{ id: 'x' }, null, { id: 'y', zh: '好' }] }).skipped).toBe(
      2,
    );
  });
});

describe('lettura del payload', () => {
  it('SELECT con token dell’utente; errore chiaro se rifiutato', async () => {
    const calls = [];
    const ok = await fetchHanziPayload({
      baseUrl: 'https://p.co/',
      anonKey: 'pub',
      getToken: async () => 'JWT',
      userId: 'u1',
      fetchFn: async (u, o) => (
        calls.push([u, o]),
        { ok: true, json: async () => [{ payload: { cards: [] } }] }
      ),
    });
    expect(ok).toEqual({ cards: [] });
    expect(calls[0][0]).toBe('https://p.co/rest/v1/user_data?select=payload&user_id=eq.u1&limit=1');
    expect(calls[0][1].method).toBeUndefined();
    await expect(
      fetchHanziPayload({
        baseUrl: 'https://p.co',
        anonKey: 'k',
        getToken: async () => 't',
        userId: 'u',
        fetchFn: async () => ({ ok: false, status: 403 }),
      }),
    ).rejects.toThrow('(403)');
  });
});
