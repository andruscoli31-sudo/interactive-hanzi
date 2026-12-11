import { describe, it, expect } from 'vitest';
import {
  FEED_KEY,
  CACHE_TTL_MS,
  MAX_ITEMS,
  createFeedStore,
  addSource,
  removeSource,
  setSourceEnabled,
  mergeItems,
  addManualItem,
  viewItems,
  countsByType,
  isFresh,
  refreshSource,
  refreshAll,
} from '../src/feed/store.js';
import { createFeedApi, FeedApiError } from '../src/feed/api.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), raw: m };
};
const item = (n, extra = {}) => ({
  guid: `g${n}`,
  title: `Notizia ${n}`,
  url: `https://x.cn/${n}`,
  canonical_url: `https://x.cn/${n}`,
  excerpt: `estratto ${n}`,
  published_at: `2026-12-0${n}T10:00:00.000Z`,
  language: 'zh-Hans',
  type: 'news',
  author: null,
  media: null,
  ...extra,
});

describe('fonti', () => {
  it('aggiunta, doppione (stesso indirizzo, barra finale e maiuscole ignorate), tipologia non valida → altro', () => {
    const s = createFeedStore(memory());
    expect(addSource(s, { title: 'A', url: 'https://x.cn/rss', category: 'news' }).status).toBe(
      'added',
    );
    expect(addSource(s, { title: 'B', url: 'https://X.cn/rss/' }).status).toBe('duplicate');
    expect(
      addSource(s, { title: 'C', url: 'https://y.cn/rss', category: 'film' }).source.category,
    ).toBe('other');
    expect(s.data.sources).toHaveLength(2);
    expect(s.data.sources[0]).toMatchObject({
      kind: 'rss',
      enabled: true,
      version: 1,
      deleted_at: null,
      last_fetched_at: null,
    });
  });
  it('persistenza: riletta dopo il ricaricamento; JSON corrotto → vuoto senza errori', () => {
    const st = memory();
    const a = createFeedStore(st);
    addSource(a, { title: 'A', url: 'https://x.cn/rss' });
    expect(createFeedStore(st).data.sources).toHaveLength(1);
    st.setItem(FEED_KEY, '{rotto');
    expect(createFeedStore(st).data).toEqual({ sources: [], items: [] });
  });
  it('commit senza spazio nello storage: false, stato in memoria intatto', () => {
    const s = createFeedStore({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    });
    addSource(s, { title: 'A', url: 'https://x.cn/rss' });
    expect(s.commit()).toBe(false);
    expect(s.data.sources).toHaveLength(1);
  });
  it('rimozione: la fonte e i suoi elementi spariscono, gli altri restano', () => {
    const s = createFeedStore(memory());
    const a = addSource(s, { title: 'A', url: 'https://x.cn/a' }).source;
    const b = addSource(s, { title: 'B', url: 'https://x.cn/b' }).source;
    mergeItems(s, a.id, [item(1), item(2)]);
    mergeItems(s, b.id, [item(3)]);
    removeSource(s, a.id);
    expect(s.data.sources.map((x) => x.title)).toEqual(['B']);
    expect(s.data.items.map((i) => i.title)).toEqual(['Notizia 3']);
  });
});

describe('elementi del feed', () => {
  const setup = () => {
    const s = createFeedStore(memory());
    const a = addSource(s, { title: 'A', url: 'https://x.cn/a', category: 'news' }).source;
    return { s, a };
  };
  it('unione: nuovi aggiunti, già presenti aggiornati e non duplicati', () => {
    const { s, a } = setup();
    expect(mergeItems(s, a.id, [item(1), item(2)], 1000)).toEqual({ added: 2, updated: 0 });
    expect(mergeItems(s, a.id, [item(2, { title: 'Titolo corretto' }), item(3)], 2000)).toEqual({
      added: 1,
      updated: 1,
    });
    expect(s.data.items).toHaveLength(3);
    expect(s.data.items.find((i) => i.guid === 'g2')).toMatchObject({
      title: 'Titolo corretto',
      version: 2,
    });
    expect(s.data.sources[0].last_fetched_at).toBe(2000);
  });
  it('si conservano solo titolo, link ed estratto (nessun testo completo)', () => {
    const { s, a } = setup();
    mergeItems(s, a.id, [{ ...item(1), body: 'TESTO COMPLETO', content: 'x' }]);
    expect(JSON.stringify(s.data.items)).not.toContain('TESTO COMPLETO');
  });
  it('ordine: più recenti prima; filtri per tipologia e per fonte; fonti disattivate nascoste', () => {
    const { s, a } = setup();
    const b = addSource(s, { title: 'B', url: 'https://x.cn/b', category: 'blog' }).source;
    mergeItems(s, a.id, [item(1), item(3, { type: 'video' })]);
    mergeItems(s, b.id, [item(2, { type: 'blog' })]);
    expect(viewItems(s).map((i) => i.guid)).toEqual(['g3', 'g2', 'g1']);
    expect(viewItems(s, { type: 'video' }).map((i) => i.guid)).toEqual(['g3']);
    expect(viewItems(s, { sourceId: b.id }).map((i) => i.guid)).toEqual(['g2']);
    expect(countsByType(s)).toMatchObject({ all: 3, video: 1, blog: 1, news: 1, music: 0 });
    expect(countsByType(s, { sourceId: a.id })).toMatchObject({ all: 2, blog: 0 });
    setSourceEnabled(s, b.id, false);
    expect(viewItems(s).map((i) => i.guid)).toEqual(['g3', 'g1']);
  });
  it('massimo 300 elementi: restano i più recenti', () => {
    const { s, a } = setup();
    const many = Array.from({ length: MAX_ITEMS + 20 }, (_, n) => ({
      ...item(1),
      guid: `m${n}`,
      canonical_url: `https://x.cn/m${n}`,
      published_at: new Date(2026, 0, 1 + n).toISOString(),
    }));
    mergeItems(s, a.id, many);
    expect(s.data.items).toHaveLength(MAX_ITEMS);
    expect(s.data.items.some((i) => i.guid === `m${MAX_ITEMS + 19}`)).toBe(true);
    expect(s.data.items.some((i) => i.guid === 'm0')).toBe(false);
  });
});

describe('link manuale', () => {
  it('aggiunto con la fonte «Link aggiunti a mano»; doppione per indirizzo canonico', () => {
    const s = createFeedStore(memory());
    const r = addManualItem(s, {
      title: ' Titolo ',
      url: 'https://x.cn/a?utm_source=z',
      canonical_url: 'https://x.cn/a',
      type: 'blog',
      excerpt: 'e',
    });
    expect(r.status).toBe('added');
    expect(r.item).toMatchObject({ title: 'Titolo', type: 'blog' });
    expect(s.data.sources).toHaveLength(1);
    expect(s.data.sources[0]).toMatchObject({ kind: 'manual', url: null });
    expect(
      addManualItem(s, { title: 'altro', url: 'https://x.cn/a', canonical_url: 'https://x.cn/a' })
        .status,
    ).toBe('duplicate');
    addManualItem(s, { title: 'Secondo', url: 'https://x.cn/b' });
    expect(s.data.sources).toHaveLength(1); // una sola fonte manuale
    expect(viewItems(s)).toHaveLength(2);
  });
  it('senza titolo usa l’indirizzo; tipologia non valida → altro', () => {
    const s = createFeedStore(memory());
    const { item: i } = addManualItem(s, { title: '  ', url: 'https://x.cn/z', type: 'film' });
    expect(i).toMatchObject({ title: 'https://x.cn/z', type: 'other' });
  });
});

describe('cache e aggiornamento', () => {
  const fakeApi = (impl) => ({ configured: true, feed: impl });
  it('un feed aggiornato da meno di 15 minuti non si richiede di nuovo; dopo sì; force ignora la cache', async () => {
    const s = createFeedStore(memory());
    const src = addSource(s, { title: 'A', url: 'https://x.cn/a', category: 'news' }).source;
    let calls = 0;
    const api = fakeApi(async () => (calls++, { items: [item(1)] }));
    expect((await refreshSource(s, src, { api, now: 1000 })).status).toBe('updated');
    expect((await refreshSource(s, src, { api, now: 1000 + CACHE_TTL_MS - 1 })).status).toBe(
      'cached',
    );
    expect(calls).toBe(1);
    expect(isFresh(src, 1000 + CACHE_TTL_MS)).toBe(false);
    expect((await refreshSource(s, src, { api, now: 1000 + CACHE_TTL_MS })).status).toBe('updated');
    expect(
      (await refreshSource(s, src, { api, now: 1000 + CACHE_TTL_MS, force: true })).status,
    ).toBe('updated');
    expect(calls).toBe(3);
  });
  it('la tipologia della fonte viene passata alla funzione', async () => {
    const s = createFeedStore(memory());
    const src = addSource(s, { title: 'A', url: 'https://x.cn/a', category: 'music' }).source;
    const seen = [];
    await refreshSource(s, src, {
      api: fakeApi(async (u, t) => (seen.push([u, t]), { items: [] })),
    });
    expect(seen).toEqual([['https://x.cn/a', 'music']]);
  });
  it('errore: restano gli elementi già scaricati e l’errore è annotato; poi si azzera', async () => {
    const s = createFeedStore(memory());
    const src = addSource(s, { title: 'A', url: 'https://x.cn/a' }).source;
    await refreshSource(s, src, { api: fakeApi(async () => ({ items: [item(1)] })), now: 1 });
    const r = await refreshSource(s, src, {
      api: fakeApi(async () => {
        throw new FeedApiError('timeout', 'Il sito non ha risposto in tempo.');
      }),
      now: 1 + CACHE_TTL_MS,
    });
    expect(r).toEqual({ status: 'error', error: 'Il sito non ha risposto in tempo.' });
    expect(s.data.items).toHaveLength(1);
    expect(src.metadata.error).toBe('Il sito non ha risposto in tempo.');
    await refreshSource(s, src, {
      api: fakeApi(async () => ({ items: [item(1)] })),
      now: 2 * CACHE_TTL_MS + 5,
    });
    expect(src.metadata.error).toBeNull();
  });
  it('fonti disattivate e manuali non si aggiornano; refreshAll le prende tutte (anche oltre 3)', async () => {
    const s = createFeedStore(memory());
    for (let n = 0; n < 5; n++) addSource(s, { title: `F${n}`, url: `https://x.cn/${n}` });
    addManualItem(s, { title: 'm', url: 'https://x.cn/m' });
    setSourceEnabled(s, s.data.sources[4].id, false);
    let calls = 0;
    const res = await refreshAll(s, { api: fakeApi(async () => (calls++, { items: [] })) });
    expect(calls).toBe(4);
    expect([...res.values()].filter((r) => r.status === 'skipped')).toHaveLength(1);
  });
});

describe('client della funzione', () => {
  const ok =
    (body, status = 200) =>
    async () =>
      new Response(JSON.stringify(body), { status });
  const cfg = { feedUrl: 'https://p.supabase.co/functions/v1/feed', anonKey: 'anon-pubblica' };
  it('non configurato: errore chiaro, nessuna richiesta', async () => {
    let called = false;
    const api = createFeedApi({
      config: { feedUrl: '', anonKey: '' },
      fetchFn: async () => (called = true),
    });
    expect(api.configured).toBe(false);
    await expect(api.feed('https://x.cn/rss')).rejects.toMatchObject({ code: 'not_configured' });
    expect(called).toBe(false);
  });
  it('richiesta: parametri, chiave pubblica nelle intestazioni', async () => {
    let seen;
    const api = createFeedApi({
      config: cfg,
      fetchFn: async (u, init) => (
        (seen = { u, init }),
        new Response(JSON.stringify({ ok: true, items: [] }))
      ),
    });
    await api.feed('https://x.cn/rss?a=1', 'news');
    const url = new URL(seen.u);
    expect(url.origin + url.pathname).toBe(cfg.feedUrl);
    expect(url.searchParams.get('url')).toBe('https://x.cn/rss?a=1');
    expect(url.searchParams.get('mode')).toBe('feed');
    expect(url.searchParams.get('type')).toBe('news');
    expect(seen.init.headers).toEqual({ apikey: 'anon-pubblica' }); // chiave non JWT: niente Bearer
    await api.page('https://x.cn/a');
    expect(new URL(seen.u).searchParams.get('mode')).toBe('page');
  });
  it('chiave publishable: solo apikey; chiave anon JWT: anche Bearer', async () => {
    let seen;
    const fetchFn = async (u, init) => (
      (seen = init.headers),
      new Response(JSON.stringify({ ok: true, items: [] }))
    );
    await createFeedApi({
      config: { ...cfg, anonKey: 'sb_publishable_abcdefghijklmnopqrstuv' },
      fetchFn,
    }).feed('https://x.cn/rss');
    expect(seen).toEqual({ apikey: 'sb_publishable_abcdefghijklmnopqrstuv' });
    await createFeedApi({ config: { ...cfg, anonKey: 'aaa.bbb.ccc' }, fetchFn }).feed('u');
    expect(seen).toEqual({ apikey: 'aaa.bbb.ccc', authorization: 'Bearer aaa.bbb.ccc' });
  });
  it('funzione non pubblicata (404 del gateway) e rete assente: messaggi distinti', async () => {
    const api404 = createFeedApi({
      config: cfg,
      fetchFn: async () =>
        new Response(
          JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }),
          {
            status: 404,
          },
        ),
    });
    await expect(api404.feed('u')).rejects.toMatchObject({ code: 'not_deployed' });
    const offline = createFeedApi({
      config: cfg,
      isOnline: () => false,
      fetchFn: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(offline.feed('u')).rejects.toMatchObject({ code: 'offline' });
  });
  it('errori: rete, autorizzazione, non è un feed (con i feed scoperti), risposta non JSON', async () => {
    const e = (fetchFn) => createFeedApi({ config: cfg, fetchFn });
    await expect(
      e(async () => {
        throw new TypeError('x');
      }).feed('u'),
    ).rejects.toMatchObject({ code: 'network' });
    await expect(e(ok({ message: 'Invalid JWT' }, 401)).feed('u')).rejects.toMatchObject({
      code: 'unauthorized',
    });
    await expect(
      e(
        ok(
          { ok: false, error: 'not_a_feed', feeds: [{ url: 'https://x.cn/rss.xml', title: 'T' }] },
          422,
        ),
      ).feed('u'),
    ).rejects.toMatchObject({
      code: 'not_a_feed',
      feeds: [{ url: 'https://x.cn/rss.xml', title: 'T' }],
    });
    await expect(
      e(async () => new Response('<html>', { status: 502 })).feed('u'),
    ).rejects.toMatchObject({ code: 'fetch_failed' });
    await expect(e(ok({ ok: false, error: 'timeout' }, 504)).feed('u')).rejects.toThrow(
      'Il sito non ha risposto in tempo.',
    );
  });
});
