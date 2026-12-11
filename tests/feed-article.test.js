import { describe, it, expect } from 'vitest';
import {
  splitSentences,
  articleCues,
  loadArticle,
  ARTICLE_CACHE_KEY,
  ARTICLE_CACHE_MAX,
  ARTICLE_TTL_MS,
} from '../src/feed/article.js';
import { FeedApiError } from '../src/feed/api.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

describe('frasi', () => {
  it('spezza dopo 。！？； con le virgolette di chiusura', () => {
    expect(splitSentences('今天很好。我们去公园！你去吗？「好」。')).toEqual([
      '今天很好。',
      '我们去公园！',
      '你去吗？',
      '「好」。',
    ]);
    expect(splitSentences('他说：“你好。”然后走了。')).toEqual(['他说：“你好。”', '然后走了。']);
  });
  it('testo senza punteggiatura finale = una frase; vuoto = nessuna', () => {
    expect(splitSentences('没有句号的标题')).toEqual(['没有句号的标题']);
    expect(splitSentences('  ')).toEqual([]);
  });
  it('cue: id stabili per paragrafo e frase, senza tempo', () => {
    const c = articleCues(['一。二。', '三']);
    expect(c.map((x) => [x.id, x.text, x.paragraph])).toEqual([
      ['p0s0', '一。', 0],
      ['p0s1', '二。', 0],
      ['p1s0', '三', 1],
    ]);
    expect(c.every((x) => x.start === null)).toBe(true);
  });
});

describe('caricamento del testo', () => {
  const URL_A = 'https://www.example.cn/a/1';
  it('testo disponibile: lo restituisce e lo ricorda; la volta dopo non chiama la rete', async () => {
    const storage = memory();
    let calls = 0;
    const api = {
      article: async () => (calls++, { article: { paragraphs: ['你好。'], truncated: true } }),
    };
    const a = await loadArticle({ api, url: URL_A, storage, now: 1000 });
    expect(a).toMatchObject({
      status: 'ok',
      paragraphs: ['你好。'],
      truncated: true,
      cached: false,
    });
    const b = await loadArticle({ api, url: URL_A, storage, now: 2000 });
    expect(b).toMatchObject({ status: 'ok', cached: true });
    expect(calls).toBe(1);
  });
  it('cache scaduta: richiede di nuovo', async () => {
    const storage = memory();
    let calls = 0;
    const api = { article: async () => (calls++, { article: { paragraphs: ['你好。'] } }) };
    await loadArticle({ api, url: URL_A, storage, now: 0 });
    await loadArticle({ api, url: URL_A, storage, now: ARTICLE_TTL_MS + 1 });
    expect(calls).toBe(2);
  });
  it('cache con al massimo N articoli (i più recenti)', async () => {
    const storage = memory();
    const api = { article: async () => ({ article: { paragraphs: ['你好。'] } }) };
    for (let i = 0; i < ARTICLE_CACHE_MAX + 5; i++)
      await loadArticle({ api, url: `https://a.example.cn/${i}`, storage, now: 1000 + i });
    const keys = Object.keys(JSON.parse(storage.getItem(ARTICLE_CACHE_KEY)));
    expect(keys.length).toBe(ARTICLE_CACHE_MAX);
    expect(keys).toContain(`https://a.example.cn/${ARTICLE_CACHE_MAX + 4}`);
    expect(keys).not.toContain('https://a.example.cn/0');
  });
  it('il sito non consente il testo / nessun testo: ripiego con messaggio, senza «Riprova»', async () => {
    const mk = (reason) => ({ article: async () => ({ article: null, reason }) });
    const a = await loadArticle({ api: mk('not_allowed'), url: URL_A });
    expect(a).toMatchObject({ status: 'fallback', reason: 'not_allowed', retry: false });
    expect(a.message).toMatch(/non consente/);
    const b = await loadArticle({ api: mk('no_text'), url: URL_A });
    expect(b).toMatchObject({ status: 'fallback', reason: 'no_text', retry: false });
  });
  it('errore di rete o di configurazione: ripiego con «Riprova» e messaggio della funzione', async () => {
    const api = {
      article: async () => {
        throw new FeedApiError('offline', 'Sei offline.');
      },
    };
    const r = await loadArticle({ api, url: URL_A });
    expect(r).toMatchObject({
      status: 'fallback',
      reason: 'error',
      retry: true,
      message: 'Sei offline.',
    });
  });
  it('un errore non entra in cache', async () => {
    const storage = memory();
    const api = {
      article: async () => {
        throw new Error('x');
      },
    };
    await loadArticle({ api, url: URL_A, storage });
    expect(storage.getItem(ARTICLE_CACHE_KEY)).toBeNull();
  });
});
