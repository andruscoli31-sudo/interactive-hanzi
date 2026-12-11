import { describe, it, expect } from 'vitest';
import { createRepo, saveWord, saveSentence } from '../src/library/repo.js';
import { SEARCH_TABS, nextTab } from '../src/search/tabs.js';
import { routeForContent, savedContents, searchSavedAll } from '../src/search/saved.js';

const store = () => {
  const d = {};
  return { getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const lesson = { id: 'demo', type: 'video', title: 'Lezione di prova', url: null };
const news = { id: 'news-1', type: 'news', title: '今天的新闻', url: 'https://example.cn/a' };
const odd = { id: 'chiave con spazi!', type: 'blog', title: 'Blog', url: null };

function seeded() {
  const repo = createRepo(store());
  saveWord(
    repo,
    {
      characters: '银行',
      syllables: ['yín', 'háng'],
      meaning: 'banca',
      sentence: '我们去银行。',
      translation: 'Andiamo in banca.',
      content: lesson,
      timestamp_ms: 19000,
    },
    1000,
  );
  saveWord(
    repo,
    {
      characters: '新闻',
      syllables: ['xīn', 'wén'],
      meaning: 'notizie',
      sentence: '今天的新闻很长。',
      content: news,
      timestamp_ms: 500,
    },
    3000,
  );
  saveSentence(repo, { sentence: '我们去银行。', content: lesson, timestamp_ms: 19000 }, 2000);
  saveSentence(repo, { sentence: '没有路由', content: odd }, 4000);
  return repo;
}

describe('schede di Ricerca', () => {
  it('sono due, nell’ordine YouTube · Salvati', () => {
    expect(SEARCH_TABS.map((t) => t.label)).toEqual(['YouTube', 'Salvati']);
  });
  it('le frecce girano in modo continuo; Home e Fine vanno ai capi', () => {
    expect(nextTab(0, 'ArrowRight')).toBe(1);
    expect(nextTab(1, 'ArrowRight')).toBe(0);
    expect(nextTab(0, 'ArrowLeft')).toBe(1);
    expect(nextTab(1, 'ArrowLeft')).toBe(0);
    expect(nextTab(1, 'Home')).toBe(0);
    expect(nextTab(0, 'End')).toBe(1);
  });
  it('gli altri tasti non cambiano scheda', () => {
    for (const k of ['Tab', 'Enter', ' ', 'a', 'Escape']) expect(nextTab(0, k), k).toBeNull();
  });
});

describe('contenuti salvati', () => {
  it('rotta del lettore solo per chiavi valide', () => {
    expect(routeForContent({ source_key: 'demo' })).toBe('#leggi/demo');
    expect(routeForContent({ source_key: 'yt-abcdefghijk' }, 1234.6)).toBe(
      '#leggi/yt-abcdefghijk@1235',
    );
    expect(routeForContent({ source_key: 'chiave con spazi!' })).toBeNull();
    expect(routeForContent(null)).toBeNull();
  });
  it('un contenuto per ogni fonte con salvataggi, dal più recente, con conteggi', () => {
    const list = savedContents(seeded());
    expect(list.map((c) => c.source_key)).toEqual(['chiave con spazi!', 'news-1', 'demo']);
    const demo = list.find((c) => c.source_key === 'demo');
    expect(demo).toMatchObject({
      saves: 2,
      words: 1,
      sentences: 1,
      type: 'video',
      route: '#leggi/demo',
    });
    expect(list.find((c) => c.source_key === 'chiave con spazi!').route).toBeNull();
  });
  it('un contenuto senza salvataggi, o con salvataggi eliminati, non compare', () => {
    const repo = seeded();
    for (const s of repo.data.saves) if (s.sentence === '没有路由') s.deleted_at = 1;
    expect(savedContents(repo).map((c) => c.source_key)).toEqual(['news-1', 'demo']);
    expect(savedContents(createRepo(store()))).toEqual([]);
  });
});

describe('ricerca nei salvati', () => {
  it('senza testo restituisce tutto, diviso in contenuti, parole e frasi', () => {
    const r = searchSavedAll(seeded(), '');
    expect(r.contents).toHaveLength(3);
    expect(r.words.map((w) => w.characters).sort()).toEqual(['新闻', '银行']);
    expect(r.sentences).toHaveLength(2);
  });
  it('cerca per caratteri, pinyin (anche senza toni), significato e titolo', () => {
    const repo = seeded();
    expect(searchSavedAll(repo, '银行').words.map((w) => w.characters)).toEqual(['银行']);
    expect(searchSavedAll(repo, 'yin2hang2').words).toHaveLength(0); // il pinyin si cerca con i toni o senza, non numerico
    expect(searchSavedAll(repo, 'yinhang').words.map((w) => w.characters)).toEqual(['银行']);
    expect(searchSavedAll(repo, 'BANCA').words).toHaveLength(1);
    const byTitle = searchSavedAll(repo, 'lezione');
    expect(byTitle.contents.map((c) => c.source_key)).toEqual(['demo']);
    expect(byTitle.words).toHaveLength(1); // anche le parole di quel contenuto (titolo della fonte)
  });
  it('nessun risultato: tre elenchi vuoti', () => {
    expect(searchSavedAll(seeded(), 'zzzz')).toEqual({ contents: [], words: [], sentences: [] });
  });
});
