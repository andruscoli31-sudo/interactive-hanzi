// Test end-to-end delle miniature delle card: copertina YouTube dall'ID, immagine del feed, immagine della pagina chiesta alla
// funzione `feed` solo per le card visibili, segnaposto quando manca o non si carica, layout intatto a 390×844. npm run e2e:thumbs
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const PAGE = `${ORIGIN}/index.html`;
const FN = 'https://fn.test/feed';
const problems = [];
let passed = 0;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const T0 = Date.parse('2026-12-10T09:00:00Z');
const YT = 'abcdefghijk';
const pageUrl = (n) => `https://news.example.cn/a/${n}`;
const PAGES = {
  [pageUrl('og')]:
    '<title>A</title><meta property="og:image" content="https://cdn.example.cn/og.png"><article><p>今天天气很好，我们去公园。</p></article>',
  [pageUrl('noimg')]: '<title>B</title><article><p>今天天气很好，我们去公园。</p></article>',
  [pageUrl('broken')]:
    '<title>C</title><meta property="og:image" content="https://cdn.example.cn/rotta.png">',
};

const feedData = () => {
  const base = {
    kind: 'rss',
    category: 'news',
    enabled: true,
    last_fetched_at: Date.now(),
    metadata: {},
    version: 1,
    created_at: 1,
    updated_at: 1,
    deleted_at: null,
  };
  const item = (id, title, url, type, i, media = null) => ({
    id,
    source_id: 's1',
    type,
    title,
    url,
    canonical_url: url,
    excerpt: '摘要',
    language: 'zh-Hans',
    published_at: new Date(T0 - i * 3_600_000).toISOString(),
    added_at: T0,
    media,
    metadata: {},
    version: 1,
    guid: null,
    created_at: 1,
    updated_at: 1,
    deleted_at: null,
  });
  return {
    sources: [{ ...base, id: 's1', title: '示例报', url: 'https://news.example.cn/rss' }],
    items: [
      item('yt', '我们去喝茶吧', `https://www.youtube.com/watch?v=${YT}`, 'video', 0),
      item('feedimg', '带图片的新闻', pageUrl('feedimg'), 'news', 1, {
        image: 'https://cdn.example.cn/feed.png',
      }),
      item('og', '页面有图片', pageUrl('og'), 'news', 2),
      item('noimg', '页面没有图片', pageUrl('noimg'), 'blog', 3),
      item('broken', '图片打不开', pageUrl('broken'), 'news', 4),
      item('song', '一首歌', 'https://music.example.cn/song/1', 'music', 5, {
        url: 'https://cdn.example.cn/s.mp3',
        type: 'audio/mpeg',
        image: 'https://cdn.example.cn/cover.png',
      }),
    ],
  };
};

async function open(browser, vp, { configured = true } = {}) {
  const context = await browser.newContext({ viewport: vp });
  await serve(context);
  const seen = { fn: [], img: [] };
  const { handleRequest } = await import(
    path.join(ROOT, 'supabase/functions/_shared/feed-core.js')
  );
  const deps = {
    allowedOrigins: [ORIGIN],
    cacheTtlMs: 0,
    XMLParser: (await import('fast-xml-parser')).XMLParser,
    fetchFn: async (url) => {
      const html = PAGES[url];
      return html
        ? new Response(html, {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          })
        : new Response('no', { status: 404 });
    },
  };
  await context.addInitScript(
    ([cfg, feed]) => {
      window.__IH_CONFIG__ = cfg;
      if (!localStorage.getItem('ih.feed')) localStorage.setItem('ih.feed', JSON.stringify(feed));
    },
    [
      configured
        ? { feedUrl: FN, anonKey: 'anon-di-prova' }
        : { feedUrl: '', anonKey: '', supabaseUrl: '' },
      feedData(),
    ],
  );
  await context.route(`${FN}**`, async (route) => {
    const r = route.request();
    seen.fn.push(new URL(r.url()).searchParams.get('url'));
    const res = await handleRequest(
      new Request(r.url(), { method: r.method(), headers: r.headers() }),
      deps,
    );
    await route.fulfill({
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      body: Buffer.from(await res.arrayBuffer()),
    });
  });
  await context.route(/(i\.ytimg\.com|cdn\.example\.cn)\//, async (route) => {
    const u = route.request().url();
    seen.img.push(u);
    if (u.includes('rotta')) return route.fulfill({ status: 404, body: 'no' });
    await route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_TUNNEL/.test(m.text()))
      problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(`${PAGE}#feed`);
  await page.waitForSelector('.feed-card--pin');
  return { context, page, seen };
}

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    problems.push(`${name}: ${e.message}`);
    console.log(`FAIL  ${name}\n      ${e.message.split('\n').slice(0, 6).join('\n      ')}`);
  }
}

const card = (page, title) =>
  page.locator('.feed-card--pin', { has: page.locator('.feed-title a', { hasText: title }) });
const hasImg = async (page, title) =>
  (await card(page, title).locator('.feed-thumb img').count()) === 1;
const hasPlaceholder = async (page, title) =>
  (await card(page, title).locator('.feed-thumb svg').count()) === 1;

(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [
    ['Telefono 390×844', { width: 390, height: 844 }],
    ['Tablet orizzontale 1180×820', { width: 1180, height: 820 }],
  ]) {
    console.log(name);
    const { context, page, seen } = await open(browser, vp);
    await page.waitForFunction(() => document.querySelector('.feed-card--pin img') && true);
    await page.waitForTimeout(800);

    await test('YouTube: copertina dall’ID; feed e copertina musicale: immagine del feed (nessuna richiesta alla funzione per loro)', async () => {
      assert.equal(
        await card(page, '我们去喝茶吧').locator('.feed-thumb img').getAttribute('src'),
        `https://i.ytimg.com/vi/${YT}/hqdefault.jpg`,
      );
      assert.equal(
        await card(page, '带图片的新闻').locator('.feed-thumb img').getAttribute('src'),
        'https://cdn.example.cn/feed.png',
      );
      assert.equal(
        await card(page, '一首歌').locator('.feed-thumb img').getAttribute('src'),
        'https://cdn.example.cn/cover.png',
      );
      assert.ok(!seen.fn.includes(pageUrl('feedimg')));
      assert.ok(!seen.fn.some((u) => u?.includes('youtube.com')));
    });
    await test('articolo con og:image: l’immagine della pagina sostituisce il segnaposto', async () => {
      await page.waitForFunction(
        (t) =>
          [...document.querySelectorAll('.feed-card--pin')].some(
            (c) => c.textContent.includes(t) && c.querySelector('.feed-thumb img'),
          ),
        '页面有图片',
      );
      assert.equal(
        await card(page, '页面有图片').locator('.feed-thumb img').getAttribute('src'),
        'https://cdn.example.cn/og.png',
      );
    });
    await test('pagina senza immagine: resta il segnaposto colorato, senza errori', async () => {
      assert.equal(await hasPlaceholder(page, '页面没有图片'), true);
      assert.equal(await hasImg(page, '页面没有图片'), false);
    });
    await test('immagine che non si carica: torna il segnaposto', async () => {
      await page.waitForFunction(
        (t) =>
          [...document.querySelectorAll('.feed-card--pin')].some(
            (c) => c.textContent.includes(t) && c.querySelector('.feed-thumb svg'),
          ),
        '图片打不开',
      );
      assert.equal(await hasImg(page, '图片打不开'), false);
    });
    await test('layout intatto: nessuno scorrimento orizzontale, miniature con proporzioni fisse', async () => {
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      const sizes = await page
        .locator('.feed-thumb')
        .evaluateAll((t) =>
          t.map((x) => [
            Math.round(x.getBoundingClientRect().width),
            Math.round(x.getBoundingClientRect().height),
          ]),
        );
      assert.ok(
        sizes.every(([w, h]) => w > 40 && h > 40),
        JSON.stringify(sizes),
      );
    });
    await test('seconda apertura: le immagini delle pagine vengono dalla cache, nessuna nuova richiesta alla funzione', async () => {
      const before = seen.fn.length;
      await page.reload();
      await page.waitForSelector('.feed-card--pin img');
      await page.waitForTimeout(600);
      assert.equal(seen.fn.length, before);
      assert.equal(await hasImg(page, '页面有图片'), true);
    });
    await context.close();
  }

  console.log('Senza servizio collegato');
  {
    const { context, page, seen } = await open(
      browser,
      { width: 390, height: 844 },
      { configured: false },
    );
    await page.waitForTimeout(600);
    await test('nessuna richiesta di immagini alla funzione; restano YouTube e immagini del feed; gli altri segnaposto', async () => {
      assert.equal(seen.fn.length, 0);
      assert.equal(await hasImg(page, '我们去喝茶吧'), true);
      assert.equal(await hasPlaceholder(page, '页面有图片'), true);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    });
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.error(`\n${problems.length} problemi:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
})();
