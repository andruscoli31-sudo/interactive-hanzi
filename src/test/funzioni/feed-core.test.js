import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import {
  assertSafeUrl,
  canonicalUrl,
  categorize,
  createXmlParser,
  decodeEntities,
  extractPage,
  extractArticle,
  pickImage,
  firstBodyImage,
  imageUrl,
  extractArticleText,
  robotsForbidsText,
  ARTICLE_MAX_CHARS,
  fetchLimited,
  handleRequest,
  htmlToText,
  looksLikeFeed,
  normalizeFeed,
  normalizeLanguage,
  toExcerpt,
  FeedError,
  parseAllowedOrigins,
  DEFAULT_ORIGINS,
} from '../../../supabase/functions/_shared/feed-core.js';

const fixture = (n) => readFileSync(`src/test/funzioni/fixtures/${n}`, 'utf8');
const parse = (xml) => createXmlParser(XMLParser).parse(xml);

describe('testo', () => {
  it('HTML → testo: tag, script, entità, spazi', () => {
    expect(
      htmlToText('<p>你好&nbsp;<b>世界</b></p><script>x()</script>&amp;lt; &#x4F60;&#22909;'),
    ).toBe('你好 世界 &lt; 你好');
    expect(decodeEntities('&quot;a&quot; &unknown; &#xZZ;')).toBe('"a" &unknown; &#xZZ;');
  });
  it('estratto: massimo 280 caratteri (per punti di codice) con puntini', () => {
    expect(toExcerpt('短')).toBe('短');
    const long = '你'.repeat(500);
    expect([...toExcerpt(long)].length).toBe(281);
    expect(toExcerpt(long).endsWith('…')).toBe(true);
    expect(toExcerpt('word '.repeat(100)).length).toBeLessThanOrEqual(281);
    expect(toExcerpt('😀'.repeat(300))).toBe('😀'.repeat(280) + '…');
  });
  it('indirizzo canonico: niente tracciamento, frammento, barra finale; query ordinata', () => {
    expect(canonicalUrl('HTTPS://News.Example.cn/a/1/?utm_source=x&id=1&b=2#top')).toBe(
      'https://news.example.cn/a/1?b=2&id=1',
    );
    expect(canonicalUrl('https://x.cn/')).toBe('https://x.cn/');
    expect(canonicalUrl('non è un url')).toBeNull();
  });
  it('lingua: zh-cn → zh-Hans, zh-TW → zh-Hant', () => {
    expect(normalizeLanguage('zh-CN')).toBe('zh-Hans');
    expect(normalizeLanguage('zh')).toBe('zh-Hans');
    expect(normalizeLanguage('zh_TW')).toBe('zh-Hant');
    expect(normalizeLanguage('en-US')).toBe('en-us');
    expect(normalizeLanguage('')).toBeNull();
  });
});

describe('normalizzazione RSS 2.0', () => {
  const { feed, items } = normalizeFeed(parse(fixture('news.rss')), {
    feedUrl: 'https://news.example.cn/rss',
  });
  it('metadati del feed', () => {
    expect(feed).toMatchObject({
      title: '示例新闻 & 评论',
      link: 'https://news.example.cn/',
      language: 'zh-Hans',
      description: '每日新闻',
    });
  });
  it('elementi: ordine per data, doppioni e voci vuote scartati', () => {
    expect(items.map((i) => i.title)).toEqual(['较新的新闻', '今天天气很好', '音频节目']); // 4 voci valide → 3 (doppione), vuota esclusa
  });
  it('titolo CDATA, link ripulito, data ISO, autore, estratto senza HTML né script', () => {
    const it = items.find((i) => i.title === '今天天气很好');
    expect(it.canonical_url).toBe('https://news.example.cn/a/1?id=1');
    expect(it.published_at).toBe('2026-12-08T08:00:00.000Z');
    expect(it.author).toBe('小明');
    expect(it.excerpt).toBe('今天天气很好，我们去 银行。');
    expect(it.language).toBe('zh-Hans');
  });
  it('content:encoded come ripiego; data non valida → null; fuso orario rispettato', () => {
    expect(items[0].excerpt).toBe('正文很长。');
    expect(items[0].published_at).toBe('2026-12-09T01:30:00.000Z');
    expect(items[2].published_at).toBeNull();
  });
  it('allegato audio: tipologia dedotta «musica» e media dichiarato', () => {
    expect(items[2]).toMatchObject({
      type: 'music',
      media: { url: 'https://cdn.example.cn/a3.mp3', type: 'audio/mpeg' },
    });
  });
  it('tipologia dichiarata dall’utente prevale sulla deduzione', () => {
    const f = normalizeFeed(parse(fixture('news.rss')), {
      feedUrl: 'https://news.example.cn/rss',
      declaredType: 'news',
    });
    expect(f.items.every((i) => i.type === 'news')).toBe(true);
  });
  it('mai il testo completo: l’estratto non supera 280 caratteri', () => {
    expect(items.every((i) => [...i.excerpt].length <= 281)).toBe(true);
    expect(JSON.stringify(items)).not.toContain('alert(1)');
  });
});

describe('normalizzazione Atom e RDF', () => {
  it('Atom: link relativo risolto, titolo HTML ripulito, allegato non scambiato per link, caratteri tradizionali', () => {
    const { feed, items } = normalizeFeed(parse(fixture('blog.atom')), {
      feedUrl: 'https://blog.example.tw/feed.xml',
      declaredType: 'blog',
    });
    expect(feed).toMatchObject({
      title: '學中文部落格',
      link: 'https://blog.example.tw/',
      language: 'zh-Hant',
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: '你好 世界',
      url: 'https://blog.example.tw/posts/hello',
      excerpt: '簡短摘要。',
      author: '老師',
      language: 'zh-Hant',
      type: 'blog',
      published_at: '2026-12-01T10:00:00.000Z',
    });
  });
  it('RSS 1.0 (RDF)', () => {
    const { feed, items } = normalizeFeed(parse(fixture('old.rdf')), {
      feedUrl: 'https://dw.example.com/rdf',
    });
    expect(feed.title).toBe('DW 中文');
    expect(items[0]).toMatchObject({
      title: '德国新闻',
      excerpt: '摘要内容',
      published_at: '2026-12-05T12:00:00.000Z',
    });
  });
  it('non è un feed: errore chiaro', () => {
    expect(() =>
      normalizeFeed(parse('<html><body>ciao</body></html>'), { feedUrl: 'https://x.cn/' }),
    ).toThrow(FeedError);
    expect(looksLikeFeed('<?xml version="1.0"?><rss version="2.0">')).toBe(true);
    expect(looksLikeFeed('<!doctype html><html>')).toBe(false);
  });
  it('feed vuoto: nessun elemento, nessun errore', () => {
    const r = normalizeFeed(parse('<rss><channel><title>t</title></channel></rss>'), {
      feedUrl: 'https://x.cn/',
    });
    expect(r.items).toEqual([]);
  });
  it('massimo 50 elementi', () => {
    const xml = `<rss><channel><title>t</title>${Array.from({ length: 80 }, (_, i) => `<item><title>n${i}</title><link>https://x.cn/${i}</link></item>`).join('')}</channel></rss>`;
    expect(normalizeFeed(parse(xml), { feedUrl: 'https://x.cn/' }).items).toHaveLength(50);
  });
});

describe('categorie', () => {
  it('dichiarata > allegato > indirizzo', () => {
    expect(categorize({ url: 'https://youtube.com/watch?v=1', declared: 'news' })).toBe('news');
    expect(categorize({ url: 'https://x.cn/a', enclosureType: 'video/mp4' })).toBe('video');
    expect(categorize({ url: 'https://x.cn/a', enclosureType: 'audio/mpeg' })).toBe('music');
    expect(categorize({ url: 'https://www.youtube.com/watch?v=1' })).toBe('video');
    expect(categorize({ url: 'https://www.bilibili.com/video/BV1' })).toBe('video');
    expect(categorize({ url: 'https://music.163.com/song?id=1' })).toBe('music');
    expect(categorize({ url: 'https://foo.medium.com/x' })).toBe('blog');
    expect(categorize({ url: 'https://x.cn/blog/post' })).toBe('blog');
    expect(categorize({ url: 'https://x.cn/china/a' })).toBe('news');
    expect(categorize({ url: 'https://x.cn/', hint: 'video' })).toBe('video');
    expect(categorize({ url: 'https://x.cn/zzz' })).toBe('other');
    expect(categorize({ url: 'rotto' })).toBe('other');
  });
});

describe('pagina web (link manuale)', () => {
  const page = extractPage(fixture('article.html'), 'https://www.example.cn/world/42/');
  it('titolo Open Graph, estratto dalla descrizione, sito, lingua, canonico', () => {
    expect(page).toMatchObject({
      title: '北京的冬天 & 雪',
      excerpt: '这是一个很短的描述，讲北京的冬天。',
      site: '示例日报',
      language: 'zh-Hans',
      canonical_url: 'https://www.example.cn/world/42',
      type: 'news',
    });
  });
  it('scopre i feed collegati dalla pagina', () => {
    expect(page.feeds).toEqual([{ url: 'https://www.example.cn/rss.xml', title: '全部新闻' }]);
  });
  it('senza descrizione usa il primo paragrafo lungo, senza script; senza titolo usa l’indirizzo', () => {
    const p = extractPage(
      '<html><body><p>corto</p><p>这里是正文的第一段，足够长，足以被用作摘要，而且没有任何描述标签可用，因为这个页面的头部什么都没有写。</p><script>x</script></body></html>',
      'https://a.example.cn/x',
    );
    expect(p.excerpt).toContain('正文的第一段');
    expect(p.title).toBe('https://a.example.cn/x');
    expect(p.excerpt).not.toContain('x()');
  });
  it('estratto limitato: non conserva il testo completo', () => {
    const long = `<meta name="description" content="${'长'.repeat(1000)}">`;
    expect([...extractPage(long, 'https://a.example.cn/').excerpt].length).toBe(281);
  });
});

describe('sicurezza (SSRF)', () => {
  it.each([
    'http://localhost/x',
    'http://127.0.0.1/',
    'http://10.0.0.5/',
    'http://192.168.1.1/',
    'http://172.16.0.1/',
    'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://[::1]/',
    'http://intranet/',
    'http://server.local/',
    'http://db.internal/',
    'https://user:pw@example.com/',
    'https://example.com:8443/',
    'ftp://example.com/',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'non un url',
  ])('rifiuta %s', (u) => {
    expect(() => assertSafeUrl(u)).toThrow(FeedError);
  });
  it.each([
    'https://www.example.com/rss',
    'http://example.cn/feed.xml',
    'https://example.com:443/x',
    'https://8.8.8.8/x',
  ])('accetta %s', (u) => {
    expect(() => assertSafeUrl(u)).not.toThrow();
  });
});

const respond = (body, init = {}) =>
  new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/xml; charset=utf-8' },
    ...init,
  });

describe('scaricamento con limiti', () => {
  it('segue i reindirizzamenti ma ricontrolla ogni salto', async () => {
    const urls = [];
    const fetchFn = async (u) => {
      urls.push(u);
      if (u === 'https://a.example.com/')
        return new Response(null, { status: 301, headers: { location: '/b' } });
      if (u === 'https://a.example.com/b') return respond('<rss/>');
      throw new Error('inatteso');
    };
    const r = await fetchLimited('https://a.example.com/', { fetchFn });
    expect(r.finalUrl).toBe('https://a.example.com/b');
    const evil = async () =>
      new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } });
    await expect(fetchLimited('https://a.example.com/', { fetchFn: evil })).rejects.toMatchObject({
      code: 'unsafe_url',
    });
  });
  it('troppi reindirizzamenti, errore HTTP, rete assente, tempo scaduto', async () => {
    const loop = async () =>
      new Response(null, { status: 302, headers: { location: 'https://a.example.com/' } });
    await expect(fetchLimited('https://a.example.com/', { fetchFn: loop })).rejects.toMatchObject({
      code: 'fetch_failed',
    });
    const notFound = async () => new Response('x', { status: 404 });
    await expect(
      fetchLimited('https://a.example.com/', { fetchFn: notFound }),
    ).rejects.toMatchObject({ code: 'upstream_status', status: 502 });
    const down = async () => {
      throw new TypeError('network');
    };
    await expect(fetchLimited('https://a.example.com/', { fetchFn: down })).rejects.toMatchObject({
      code: 'fetch_failed',
    });
    const slow = async () => {
      throw Object.assign(new Error('t'), { name: 'TimeoutError' });
    };
    await expect(fetchLimited('https://a.example.com/', { fetchFn: slow })).rejects.toMatchObject({
      code: 'timeout',
      status: 504,
    });
  });
  it('risposta troppo grande: interrotta', async () => {
    const big = async () => respond('x'.repeat(5000));
    await expect(
      fetchLimited('https://a.example.com/', { fetchFn: big, maxBytes: 1000 }),
    ).rejects.toMatchObject({ code: 'too_large', status: 413 });
  });
  it('codifica GBK dichiarata nell’XML o nell’intestazione', async () => {
    const gbk = new Uint8Array([0xc4, 0xe3, 0xba, 0xc3]); // 你好
    const head = new TextEncoder().encode('<?xml version="1.0" encoding="gb2312"?><t>');
    const body = new Uint8Array([...head, ...gbk]);
    const r = await fetchLimited('https://a.example.com/', {
      fetchFn: async () => respond(body, { headers: { 'content-type': 'text/xml' } }),
    });
    expect(r.text).toContain('你好');
    const r2 = await fetchLimited('https://a.example.com/', {
      fetchFn: async () => respond(gbk, { headers: { 'content-type': 'text/html; charset=gbk' } }),
    });
    expect(r2.text).toBe('你好');
  });
});

describe('gestore HTTP', () => {
  const mk = (map) => async (u) => {
    const v = map[u];
    if (!v) return new Response('no', { status: 404 });
    return respond(v.body, { headers: { 'content-type': v.type ?? 'text/xml' } });
  };
  const deps = (map, extra = {}) => ({
    fetchFn: mk(map),
    XMLParser,
    allowedOrigins: ['https://app.example.org'],
    cache: new Map(),
    ...extra,
  });
  const call = (d, qs, init = {}) =>
    handleRequest(new Request(`https://fn.test/feed?${qs}`, init), d);
  const FEED = 'https://news.example.cn/rss';

  it('feed: JSON normalizzato, intestazioni di cache e CORS solo per l’origine ammessa', async () => {
    const d = deps({ [FEED]: { body: fixture('news.rss') } });
    const r = await call(d, `url=${encodeURIComponent(FEED)}&mode=feed&type=news`, {
      headers: { origin: 'https://app.example.org' },
    });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('https://app.example.org');
    expect(r.headers.get('cache-control')).toContain('max-age=300');
    const body = await r.json();
    expect(body).toMatchObject({ ok: true, kind: 'feed', feed: { title: '示例新闻 & 评论' } });
    expect(body.items.length).toBe(3);
    const other = await call(d, `url=${encodeURIComponent(FEED)}`, {
      headers: { origin: 'https://evil.example' },
    });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('cache: la seconda richiesta non contatta il sito; scade dopo il tempo previsto', async () => {
    let calls = 0;
    let t = 1_000_000;
    const d = deps(
      {},
      {
        fetchFn: async () => (calls++, respond(fixture('news.rss'))),
        now: () => t,
      },
    );
    const qs = `url=${encodeURIComponent(FEED)}`;
    expect((await call(d, qs)).headers.get('x-cache')).toBe('MISS');
    expect((await call(d, qs)).headers.get('x-cache')).toBe('HIT');
    expect(calls).toBe(1);
    t += 301_000;
    expect((await call(d, qs)).headers.get('x-cache')).toBe('MISS');
    expect(calls).toBe(2);
  });
  it('pagina: modalità page restituisce titolo ed estratto', async () => {
    const U = 'https://www.example.cn/world/42/';
    const d = deps({ [U]: { body: fixture('article.html'), type: 'text/html; charset=utf-8' } });
    const body = await (await call(d, `url=${encodeURIComponent(U)}&mode=page`)).json();
    expect(body).toMatchObject({ ok: true, kind: 'page', page: { title: '北京的冬天 & 雪' } });
  });
  it('un indirizzo che non è un feed: 422 con i feed scoperti nella pagina', async () => {
    const U = 'https://www.example.cn/world/42/';
    const d = deps({ [U]: { body: fixture('article.html'), type: 'text/html' } });
    const r = await call(d, `url=${encodeURIComponent(U)}&mode=feed`);
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({
      ok: false,
      error: 'not_a_feed',
      feeds: [{ url: 'https://www.example.cn/rss.xml' }],
    });
  });
  it('richieste non valide', async () => {
    const d = deps({});
    expect((await call(d, '')).status).toBe(400);
    expect((await call(d, 'url=http%3A%2F%2Flocalhost%2F')).status).toBe(400);
    expect((await call(d, 'url=https%3A%2F%2Fa.example.com%2F&mode=zip')).status).toBe(400);
    expect((await call(d, 'url=https%3A%2F%2Fa.example.com%2F&type=film')).status).toBe(400);
    expect((await call(d, 'url=https%3A%2F%2Fa.example.com%2F', { method: 'POST' })).status).toBe(
      405,
    );
    expect((await call(d, 'url=https%3A%2F%2Fa.example.com%2F')).status).toBe(502); // 404 a monte
  });
  it('origini predefinite: GitHub Pages e app Android ammesse anche senza ALLOWED_ORIGINS', async () => {
    const list = parseAllowedOrigins('');
    expect(list).toEqual(DEFAULT_ORIGINS);
    expect(parseAllowedOrigins(' https://a.example.org/ , https://localhost')).toEqual([
      ...DEFAULT_ORIGINS,
      'https://a.example.org',
    ]);
    const d = deps({}, { allowedOrigins: parseAllowedOrigins(undefined) });
    for (const origin of ['https://andruscoli31-sudo.github.io', 'https://localhost']) {
      const pre = await handleRequest(
        new Request('https://fn.test/feed', { method: 'OPTIONS', headers: { origin } }),
        d,
      );
      expect(pre.headers.get('access-control-allow-origin')).toBe(origin);
      expect(pre.headers.get('access-control-allow-headers')).toContain('apikey');
    }
    const evil = await handleRequest(
      new Request('https://fn.test/feed', {
        method: 'OPTIONS',
        headers: { origin: 'https://evil.example' },
      }),
      d,
    );
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('chiave pubblica richiesta (APP_PUBLIC_KEY): apikey o Bearer, 401 con CORS se manca', async () => {
    const d = deps({ [FEED]: { body: fixture('news.rss') } }, { requireKey: 'sb_publishable_x' });
    const qs = `url=${encodeURIComponent(FEED)}`;
    const origin = 'https://app.example.org';
    const no = await call(d, qs, { headers: { origin } });
    expect(no.status).toBe(401);
    expect(no.headers.get('access-control-allow-origin')).toBe(origin);
    expect((await no.json()).error).toBe('unauthorized');
    expect((await call(d, qs, { headers: { apikey: 'sb_publishable_x' } })).status).toBe(200);
    expect(
      (await call(d, qs, { headers: { authorization: 'Bearer sb_publishable_x' } })).status,
    ).toBe(200);
  });
  it('preflight CORS e errore interno senza dettagli', async () => {
    const d = deps({});
    const pre = await handleRequest(
      new Request('https://fn.test/feed', {
        method: 'OPTIONS',
        headers: { origin: 'https://app.example.org' },
      }),
      d,
    );
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers')).toContain('authorization');
    const Broken = class {
      parse() {
        throw new TypeError('boom interno');
      }
    };
    const boom = await call(
      deps({ 'https://a.example.com/': { body: '<rss><channel/></rss>' } }, { XMLParser: Broken }),
      'url=https%3A%2F%2Fa.example.com%2F',
    );
    expect(boom.status).toBe(500);
    expect(JSON.stringify(await boom.json())).not.toMatch(/TypeError|stack/i);
  });
});

describe('testo dell’articolo', () => {
  const PAGE = `<html lang="zh-CN"><head><title>今天天气</title><meta property="og:site_name" content="示例报"></head><body>
    <nav><p>首页 新闻 体育 娱乐</p></nav>
    <article><h2>天气很好</h2><p>今天天气很好，我们去公园散步。</p><p>Read more here</p>
    <p>公园里有很多人，孩子们在玩。<b>开心</b>。</p><script>var x = "不要这个文字";</script></article>
    <aside><p>相关推荐：不要这一段文字</p></aside><footer><p>版权所有 示例报</p></footer></body></html>`;
  it('prende i paragrafi cinesi di <article>, senza menu, barre laterali, piè di pagina e script', () => {
    const r = extractArticleText(PAGE);
    expect(r.paragraphs).toEqual([
      '天气很好',
      '今天天气很好，我们去公园散步。',
      '公园里有很多人，孩子们在玩。开心。',
    ]);
    expect(r.truncated).toBe(false);
  });
  it('senza <article> usa <main>, poi la pagina intera', () => {
    expect(
      extractArticleText('<main><p>这是主要内容的一段文字。</p></main><p>别的文字内容在这里。</p>')
        .paragraphs,
    ).toEqual(['这是主要内容的一段文字。']);
    expect(extractArticleText('<div><p>只有这一段文字内容。</p></div>').paragraphs.length).toBe(1);
  });
  it('limiti: oltre il massimo di caratteri si ferma e lo segnala', () => {
    const p = `<p>${'字'.repeat(1500)}</p>`;
    const r = extractArticleText(`<article>${p.repeat(10)}</article>`);
    expect(r.truncated).toBe(true);
    expect(r.paragraphs.join('').length).toBeLessThanOrEqual(ARTICLE_MAX_CHARS);
    expect(r.paragraphs.length).toBeGreaterThan(0);
  });
  it('il sito vieta archivio o anteprime (robots): nessun testo, solo il motivo', () => {
    for (const rule of ['noarchive', 'index, nosnippet', 'none', 'max-snippet:0'])
      expect(robotsForbidsText(`<meta name="robots" content="${rule}">`)).toBe(true);
    expect(robotsForbidsText('<meta name="robots" content="index, follow">')).toBe(false);
    const r = extractArticle(
      `<meta name="robots" content="noarchive"><title>X</title><article><p>今天天气很好，我们去公园散步。</p></article>`,
      'https://a.example.com/x',
    );
    expect(r.article).toBeNull();
    expect(r.reason).toBe('not_allowed');
    expect(r.title).toBe('X');
  });
  it('pagina senza testo cinese: reason no_text; con testo: titolo, sito e lingua', () => {
    expect(
      extractArticle('<p>Only English text here.</p>', 'https://a.example.com/x'),
    ).toMatchObject({
      article: null,
      reason: 'no_text',
    });
    const r = extractArticle(PAGE, 'https://www.example.cn/a/1');
    expect(r).toMatchObject({ title: '今天天气', site: '示例报', language: 'zh-Hans' });
    expect(r.article.paragraphs.length).toBe(3);
  });
});

describe('gestore HTTP: mode=article', () => {
  const URL_A = 'https://www.example.cn/a/1';
  const d = (html) => ({
    fetchFn: async () => respond(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }),
    XMLParser,
    allowedOrigins: [],
    cache: new Map(),
  });
  const get = (deps, qs) => handleRequest(new Request(`https://fn.test/feed?${qs}`), deps);
  it('restituisce kind=article con i paragrafi; la cache è separata da mode=page', async () => {
    const deps = d('<title>T</title><article><p>今天天气很好，我们去公园散步。</p></article>');
    const a = await (await get(deps, `url=${encodeURIComponent(URL_A)}&mode=article`)).json();
    expect(a).toMatchObject({
      ok: true,
      kind: 'article',
      article: { paragraphs: ['今天天气很好，我们去公园散步。'] },
    });
    const p = await (await get(deps, `url=${encodeURIComponent(URL_A)}&mode=page`)).json();
    expect(p.kind).toBe('page');
    expect(p.article).toBeUndefined();
  });
  it('modalità sconosciuta: 400', async () => {
    const r = await get(d(''), `url=${encodeURIComponent(URL_A)}&mode=full`);
    expect(r.status).toBe(400);
  });
});

describe('immagine di anteprima', () => {
  const BASE = 'https://www.example.cn/a/1';
  it('og:image ha la precedenza, poi twitter:image, poi link image_src; indirizzi relativi risolti', () => {
    expect(
      pickImage(
        '<meta property="og:image" content="/img/foto.jpg"><meta name="twitter:image" content="https://cdn.example.cn/t.jpg">',
        BASE,
      ),
    ).toBe('https://www.example.cn/img/foto.jpg');
    expect(
      pickImage('<meta content="https://cdn.example.cn/t.jpg" name="twitter:image">', BASE),
    ).toBe('https://cdn.example.cn/t.jpg');
    expect(pickImage('<link rel="image_src" href="//cdn.example.cn/l.png">', BASE)).toBe(
      'https://cdn.example.cn/l.png',
    );
    expect(pickImage('<meta property="og:image" content="a&amp;b.jpg">', BASE)).toBe(
      'https://www.example.cn/a/a&b.jpg',
    );
  });
  it('senza metadati prende la prima immagine significativa del corpo (in <article>), non logo, icone, SVG, GIF o immagini minuscole', () => {
    const html = `<header><img src="/header.jpg"></header><div><img src="/logo.png"></div>
      <article><img src="/pixel.gif" width="1" height="1"><img src="/icona.svg"><img src="/x/piccola.jpg" width="40" height="40">
      <img class="avatar" src="/x/a.jpg"><img data-src="/x/grande.jpg" src="data:image/gif;base64,AAA" width="800"><p>文字</p></article>`;
    expect(pickImage(html, BASE)).toBe('https://www.example.cn/x/grande.jpg');
  });
  it('nessuna immagine utile: stringa vuota (l’app mostra il segnaposto)', () => {
    expect(pickImage('<p>solo testo</p>', BASE)).toBe('');
    expect(
      pickImage(
        '<meta property="og:image" content="javascript:alert(1)"><img src="data:image/png;base64,AAAA">',
        BASE,
      ),
    ).toBe('');
    expect(firstBodyImage('<img src="/logo.png"><img src="/sprite.png">', BASE)).toBe('');
  });
  it('solo indirizzi http(s)', () => {
    expect(imageUrl('ftp://x.cn/a.jpg', BASE)).toBe('');
    expect(imageUrl('', BASE)).toBe('');
    expect(imageUrl('/a.jpg', BASE)).toBe('https://www.example.cn/a.jpg');
  });
  it('pagina e articolo restituiscono l’immagine (o null)', () => {
    const html =
      '<title>T</title><meta property="og:image" content="/p.jpg"><article><p>今天天气很好，我们去公园散步。</p></article>';
    expect(extractPage(html, BASE).image).toBe('https://www.example.cn/p.jpg');
    expect(extractArticle(html, BASE).image).toBe('https://www.example.cn/p.jpg');
    expect(extractPage('<title>T</title>', BASE).image).toBeNull();
  });
  it('voci RSS: media:thumbnail, media:content image, enclosure image, prima <img> del testo; audio+immagine insieme', () => {
    const rss = (item) =>
      `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>X</title>${item}</channel></rss>`;
    const items = (xml) =>
      normalizeFeed(parse(rss(xml)), { feedUrl: 'https://f.example.cn/rss' }).items;
    expect(
      items(
        '<item><title>a</title><link>https://f.example.cn/1</link><media:thumbnail url="https://cdn.example.cn/th.jpg"/></item>',
      )[0].media,
    ).toEqual({ image: 'https://cdn.example.cn/th.jpg' });
    expect(
      items(
        '<item><title>a</title><link>https://f.example.cn/1</link><media:content url="https://cdn.example.cn/m.jpg" medium="image"/></item>',
      )[0].media.image,
    ).toBe('https://cdn.example.cn/m.jpg');
    expect(
      items(
        '<item><title>a</title><link>https://f.example.cn/1</link><enclosure url="https://cdn.example.cn/e.png" type="image/png"/></item>',
      )[0].media.image,
    ).toBe('https://cdn.example.cn/e.png');
    expect(
      items(
        '<item><title>a</title><link>https://f.example.cn/1</link><description>&lt;p&gt;&lt;img src="/in/foto.jpg" width="600"&gt;&lt;/p&gt;</description></item>',
      )[0].media.image,
    ).toBe('https://f.example.cn/in/foto.jpg');
    const both = items(
      '<item><title>a</title><link>https://f.example.cn/1</link><enclosure url="https://cdn.example.cn/s.mp3" type="audio/mpeg"/><media:thumbnail url="https://cdn.example.cn/c.jpg"/></item>',
    )[0];
    expect(both.media).toEqual({
      url: 'https://cdn.example.cn/s.mp3',
      type: 'audio/mpeg',
      image: 'https://cdn.example.cn/c.jpg',
    });
    expect(both.type).toBe('music');
    expect(
      items('<item><title>a</title><link>https://f.example.cn/1</link></item>')[0].media,
    ).toBeNull();
  });
});
