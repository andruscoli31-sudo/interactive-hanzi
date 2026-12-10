import { describe, it, expect } from 'vitest';
import {
  buildContext,
  scoreItem,
  recommend,
  host,
  WEIGHTS,
  EXPLANATION,
} from '../src/recommend/score.js';
import { createRepo, saveWord, saveSentence } from '../src/library/repo.js';
import { createCollection, addToCollection } from '../src/library/collections.js';
import { normalizeSettings } from '../src/settings/settings.js';

const store = () => {
  const d = {};
  return { getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const settings = (content = {}) => normalizeSettings({ content });
const news = { id: 'n', url: 'https://www.ex.cn/a/1', title: '', excerpt: '', type: 'news' };
const item = (over) => ({ ...news, ...over });

const seeded = () => {
  const repo = createRepo(store());
  const c = { id: 'c1', type: 'news', title: 'Articolo salvato', url: 'https://ex.cn/old' };
  saveWord(repo, {
    characters: '银行',
    syllables: ['yín', 'háng'],
    meaning: 'banca',
    sentence: 's',
    content: c,
  });
  saveWord(repo, {
    characters: '饭店',
    syllables: ['fàn', 'diàn'],
    meaning: 'hotel',
    sentence: 't',
    content: c,
    timestamp_ms: 5,
  });
  saveWord(repo, {
    characters: '我',
    syllables: ['wǒ'],
    meaning: 'io',
    sentence: 'u',
    content: c,
    timestamp_ms: 9,
  });
  return repo;
};

describe('consigli: contesto', () => {
  it('le parole studiate sono quelle del vocabolario, senza singoli caratteri', () => {
    const ctx = buildContext(seeded(), settings());
    expect(ctx.words.sort()).toEqual(['银行', '饭店']);
  });
  it('siti salvati: contenuti salvati o in raccolta, per host senza www', () => {
    const repo = seeded();
    expect(buildContext(repo, settings()).hosts.get('ex.cn')).toBe(1);
    const c2 = { id: 'c2', type: 'blog', title: 'B', url: 'https://www.blog.tw/x' };
    saveSentence(repo, { sentence: '你好。', content: c2 });
    expect(buildContext(repo, settings()).hosts.get('blog.tw')).toBe(1);
    expect(host('non un url')).toBeNull();
  });
  it('le tipologie contano solo se ristrette', () => {
    expect(buildContext(seeded(), settings()).typesNarrowed).toBe(false);
    expect(buildContext(seeded(), settings({ types: ['news'] })).typesNarrowed).toBe(true);
  });
  it('contenuti in una raccolta contano come salvati', () => {
    const repo = createRepo(store());
    const c = { id: 'c9', type: 'blog', title: 'B', url: 'https://x.org/p' };
    saveSentence(repo, { sentence: '好。', content: c });
    repo.data.saves.length = 0; // solo la raccolta, nessun salvataggio
    const col = createCollection(repo, 'Blog');
    addToCollection(repo, col.id, 'content', repo.data.contents[0].id);
    expect(buildContext(repo, settings()).hosts.get('x.org')).toBe(1);
  });
});

describe('consigli: punteggio spiegato', () => {
  const ctx = (extra = {}) => ({
    words: ['银行', '饭店', '学习'],
    interests: [],
    types: ['video', 'music', 'news', 'text', 'blog', 'other'],
    typesNarrowed: false,
    hosts: new Map(),
    ...extra,
  });
  it('parole che stai studiando: +3 ciascuna e motivo con il conteggio', () => {
    const r = scoreItem(item({ title: '银行和饭店', excerpt: '我们学习中文' }), ctx());
    expect(r.score).toBe(3 * WEIGHTS.word);
    expect(r.reasons).toHaveLength(1);
    expect(r.reasons[0].text).toBe('contiene 3 parole che stai studiando: 银行, 饭店, 学习');
  });
  it('singolare e tetto a 5 parole', () => {
    const one = scoreItem(item({ title: '去银行' }), ctx());
    expect(one.reasons[0].text).toBe('contiene 1 parola che stai studiando: 银行');
    const many = Array.from({ length: 8 }, (_, i) => `词语${i}`);
    const r = scoreItem(item({ title: many.join('') }), ctx({ words: many }));
    expect(r.score).toBe(WEIGHTS.maxWords * WEIGHTS.word);
    expect(r.reasons[0].text).toMatch(/contiene 8 parole.*…$/);
  });
  it('interessi: +4 per interesse, al massimo due', () => {
    const r = scoreItem(
      item({ title: '历史与音乐', excerpt: '科技' }),
      ctx({ interests: ['storia', 'musica', 'tecnologia', 'cucina'] }),
    );
    expect(r.score).toBe(2 * WEIGHTS.interest);
    expect(r.reasons.map((x) => x.text)).toEqual([
      'parla di «storia», uno dei tuoi interessi',
      'parla di «musica», uno dei tuoi interessi',
    ]);
  });
  it('tipologia: solo se ristretta e coincidente', () => {
    const narrow = ctx({ types: ['news'], typesNarrowed: true });
    expect(scoreItem(item({ type: 'news' }), narrow).reasons[0].text).toBe(
      'è della tipologia che hai scelto: Notizie',
    );
    expect(scoreItem(item({ type: 'blog' }), narrow).score).toBe(0);
    expect(scoreItem(item({ type: 'news' }), ctx()).score).toBe(0);
  });
  it('fonte salvata: +2, e +3 da tre salvataggi', () => {
    const one = scoreItem(
      item({ url: 'https://www.ex.cn/z' }),
      ctx({ hosts: new Map([['ex.cn', 1]]) }),
    );
    expect(one.score).toBe(WEIGHTS.source);
    expect(one.reasons[0].text).toBe('viene da ex.cn, da cui hai già salvato 1 contenuto');
    const often = scoreItem(
      item({ url: 'https://ex.cn/z' }),
      ctx({ hosts: new Map([['ex.cn', 4]]) }),
    );
    expect(often.score).toBe(WEIGHTS.sourceOften);
  });
  it('il punteggio è la somma dei punti dei motivi', () => {
    const r = scoreItem(
      item({ title: '银行的历史', url: 'https://ex.cn/q' }),
      ctx({
        interests: ['storia'],
        types: ['news'],
        typesNarrowed: true,
        hosts: new Map([['ex.cn', 1]]),
      }),
    );
    expect(r.reasons.map((x) => x.kind)).toEqual(['words', 'interest', 'type', 'source']);
    expect(r.score).toBe(r.reasons.reduce((s, x) => s + x.points, 0));
    expect(r.score).toBe(3 + 4 + 2 + 2);
  });
});

describe('consigli: ordinamento', () => {
  const ctx = { words: ['银行'], interests: [], types: [], typesNarrowed: false, hosts: new Map() };
  it('per punteggio, poi per data; senza motivi non compare; limite rispettato', () => {
    const items = [
      item({ id: 'a', title: '无关', published_at: '2026-01-05' }),
      item({ id: 'b', title: '银行', published_at: '2026-01-01' }),
      item({ id: 'c', title: '银行银行', published_at: '2026-01-03' }),
      item({ id: 'd', title: '银行', published_at: '2026-01-04' }),
    ];
    expect(recommend(items, ctx).map((r) => r.item.id)).toEqual(['d', 'c', 'b']);
    expect(recommend(items, ctx, { limit: 1 }).map((r) => r.item.id)).toEqual(['d']);
    expect(recommend([], ctx)).toEqual([]);
  });
  it('senza dati nessun consiglio', () => {
    const empty = buildContext(createRepo(store()), settings());
    expect(recommend([item({ title: '银行' })], empty)).toEqual([]);
  });
  it('la spiegazione mostrata usa gli stessi pesi del codice', () => {
    const text = EXPLANATION.join(' ');
    expect(text).toContain(`+${WEIGHTS.word}`);
    expect(text).toContain(`+${WEIGHTS.interest}`);
    expect(text).toMatch(/Nessun modello di apprendimento automatico/);
  });
});
