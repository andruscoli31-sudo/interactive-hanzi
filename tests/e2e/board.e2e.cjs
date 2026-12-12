/* global axe */
// Test end-to-end della FASE 2: Feed a colonne (stile Pinterest). Colonne per larghezza, card, filtri a pillole,
// «Solo salvati», scorrimento a pagine, apertura DENTRO l'app e ritorno con lo scorrimento preservato,
// video nel lettore, caso di incorporamento non consentito. Dati nel dispositivo (nessuna rete). npm run e2e:board
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN, openCardTitle } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const problems = [];
let passed = 0;

const T0 = Date.parse('2026-12-10T09:00:00Z');
const TYPES = ['news', 'video', 'blog', 'music', 'text'];
const YT = 'abcdefghijk';

/** 30 elementi di 3 fonti (una spenta), tipologie miste; il n. 2 è un video YouTube, il n. 7 un video NON incorporabile. */
function dataset() {
  const sources = [
    ['s1', 'BBC 中文', true],
    ['s2', 'DW 中文', true],
    ['s3', 'Fonte spenta', false],
  ].map(([id, title, enabled]) => ({
    id,
    kind: 'rss',
    title,
    url: `https://x.example/${id}`,
    category: 'news',
    enabled,
    last_fetched_at: Date.now(),
    metadata: {},
    version: 1,
    created_at: 1,
    updated_at: 1,
    deleted_at: null,
  }));
  const items = Array.from({ length: 30 }, (_, i) => {
    const type = TYPES[i % TYPES.length];
    const yt = i === 2;
    const embed = i === 7;
    return {
      id: `it${i}`,
      source_id: i % 2 ? 's2' : 's1',
      type: yt ? 'video' : embed ? 'video' : type,
      title: yt
        ? '我们去喝茶吧'
        : `第${i}条：${['天气', '新闻', '学习', '音乐', '故事'][i % 5]}很好`,
      url: yt ? `https://www.youtube.com/watch?v=${YT}` : `https://site.example/${i}`,
      canonical_url: yt ? `https://www.youtube.com/watch?v=${YT}` : `https://site.example/${i}`,
      excerpt: `摘要${i}：这是一段很短的说明。`,
      language: 'zh-Hans',
      published_at: new Date(T0 - i * 3_600_000).toISOString(),
      added_at: T0,
      media: null,
      metadata: {},
      version: 1,
      guid: null,
      created_at: 1,
      updated_at: 1,
      deleted_at: null,
    };
  });
  items.push({ ...items[0], id: 'off1', source_id: 's3', title: '来自已关闭的来源' });
  items[7].title = '不能嵌入的视频';
  return { sources, items };
}

/** Un contenuto salvato (lezione di prova, apribile nel lettore) e uno salvato NON incorporabile. */
function library() {
  const stamp = { created_at: T0 - 1000, updated_at: T0 - 1000, version: 1, deleted_at: null };
  const contents = [
    { id: 'c1', source_key: 'demo', type: 'video', title: '示例课程', url: null, ...stamp },
    {
      id: 'c2',
      source_key: 'demo-esterno',
      type: 'video',
      title: '外部视频',
      url: 'https://example.org/v',
      ...stamp,
    },
    {
      id: 'c3',
      source_key: 'senza rotta!',
      type: 'text',
      title: '没有路径的文章',
      url: 'https://example.org/t',
      ...stamp,
    },
  ];
  const saves = contents.map((c, i) => ({
    id: `sv${i}`,
    kind: 'sentence',
    lexical_item_id: null,
    occurrence_id: null,
    content_id: c.id,
    sentence: '你好。',
    timestamp_ms: 1000,
    segment_ref: null,
    translation: null,
    note: null,
    ...stamp,
    created_at: T0 + i * 1000, // più recenti di tutti gli elementi
  }));
  return {
    contents,
    lexical_items: [],
    occurrences: [],
    saves,
    collections: [],
    collection_contents: [],
    collection_lexical_items: [],
    drafts: [],
  };
}

async function open(browser, vp, hash = '#feed') {
  const context = await browser.newContext({ viewport: vp });
  await serve(context);
  const d = dataset();
  await context.addInitScript(
    ([feed, lib]) => {
      if (!localStorage.getItem('ih.feed')) {
        localStorage.setItem('ih.feed', JSON.stringify(feed));
        localStorage.setItem('ih.library', JSON.stringify(lib));
      }
      window.__IH_CONFIG__ = { feedUrl: '', anonKey: '', supabaseUrl: '' };
    },
    [d, library()],
  );
  const page = await context.newPage();
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !/ERR_TUNNEL|Failed to load resource/.test(m.text()) &&
      problems.push(`console: ${m.text()}`),
  );
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(PAGE + hash);
  await page.waitForSelector('.feed-card--pin');
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    problems.push(`${name}: ${e.message}`);
    console.log(`FAIL  ${name}\n      ${e.message.split('\n').slice(0, 8).join('\n      ')}`);
  }
}

const cards = (page) => page.locator('.feed-card--pin');
const cardTitles = (page) =>
  page.locator('.feed-card--pin .feed-title a').evaluateAll((a) => a.map((x) => x.textContent));
const scrollY = (page) =>
  page.evaluate(() =>
    matchMedia('(min-width: 1100px)').matches
      ? document.querySelector('[data-panel=feed]').scrollTop
      : document.scrollingElement.scrollTop,
  );
const scrollTo = (page, y) =>
  page.evaluate((y) => {
    const el = matchMedia('(min-width: 1100px)').matches
      ? document.querySelector('[data-panel=feed]')
      : document.scrollingElement;
    el.scrollTop = y;
  }, y);
const columnXs = (page) =>
  page
    .locator('.feed-col')
    .evaluateAll((cols) => cols.map((c) => Math.round(c.getBoundingClientRect().x)));

async function axeScan(page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return r.violations.map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    );
  });
}

(async () => {
  const browser = await chromium.launch();

  for (const [name, vp, cols] of [
    ['Telefono 390×844', { width: 390, height: 844 }, 2],
    ['Tablet verticale 834×1112', { width: 834, height: 1112 }, 2],
    ['Tablet orizzontale 1180×820', { width: 1180, height: 820 }, 3],
  ]) {
    console.log(name);
    const { context, page } = await open(browser, vp);
    await test(`${cols} colonne, card affiancate e ordinate, nessuno scorrimento orizzontale`, async () => {
      const xs = await columnXs(page);
      assert.equal(xs.length, cols);
      assert.equal(new Set(xs).size, cols, `colonne a x=${xs}`);
      assert.ok(xs.every((x, i) => i === 0 || x > xs[i - 1]));
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      // le card di una colonna hanno la stessa x e larghezza uguale tra le colonne
      const widths = await page
        .locator('.feed-col')
        .evaluateAll((cs) => cs.map((c) => Math.round(c.getBoundingClientRect().width)));
      assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, widths.join(','));
    });
    await test('ogni card: miniatura (segnaposto per tipologia), titolo cinese, pinyin, fonte, data, tipologia', async () => {
      const first = page.locator('.feed-card--pin:not([data-saved])').first();
      assert.equal(await first.locator('.feed-thumb').count(), 1);
      assert.match(await first.getAttribute('data-type'), /^(news|video|blog|music|text)$/);
      assert.match(await first.locator('.feed-title a').getAttribute('lang'), /zh-Hans/);
      await page.waitForFunction(
        () => document.querySelector('.feed-card--pin [data-py]').textContent.length > 0,
      );
      assert.match(await first.locator('[data-py]').innerText(), /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜa-z]/);
      assert.match(await first.locator('.feed-meta').innerText(), /(BBC|DW) 中文 · \d+ dic 2026/);
      assert.equal(await first.locator('.feed-thumb').getAttribute('aria-hidden'), 'true');
    });
    await test('il segnaposto cambia colore con la tipologia', async () => {
      const bg = await page.evaluate(() => {
        const out = {};
        for (const c of document.querySelectorAll('.feed-card--pin'))
          out[c.dataset.type] = getComputedStyle(c.querySelector('.feed-thumb')).backgroundColor;
        return out;
      });
      assert.ok(new Set(Object.values(bg)).size >= 4, JSON.stringify(bg));
    });
    await test('il pulsante Pinyin nasconde il pinyin delle card e lo rimostra', async () => {
      const py = page.locator('.feed-card--pin [data-py]').first();
      assert.equal(await py.isVisible(), true);
      await page.click('#pinyin-toggle');
      assert.equal(await py.isVisible(), false);
      await page.click('#pinyin-toggle');
      assert.equal(await py.isVisible(), true);
    });
    await test('le fonti spente non compaiono; i salvati sono mescolati ai nuovi per data', async () => {
      const t_ = await cardTitles(page);
      assert.ok(!t_.includes('来自已关闭的来源'));
      for (const t of ['外部视频', '没有路径的文章', '示例课程']) assert.ok(t_.includes(t), t);
      assert.equal(await page.locator('article.feed-card--pin[data-saved]').count(), 3);
      assert.match(await page.locator('.feed-saved').first().innerText(), /Salvato/);
    });
    await context.close();
  }

  console.log('Filtri e pagine (1180×820)');
  {
    const { context, page } = await open(browser, { width: 1180, height: 820 });
    await test('scorrimento a pagine: 12 card, poi «Mostra altri» (o scorrendo) ne aggiunge altre senza ridisegnare le prime', async () => {
      await page.waitForTimeout(300);
      const n0 = await cards(page).count();
      assert.ok(n0 >= 12 && n0 <= 24, `n0=${n0}`);
      const firstEl = await cards(page).first().elementHandle();
      await page.evaluate(() => (window.__mark = document.querySelector('.feed-card--pin')));
      await scrollTo(page, 100000);
      await page.waitForFunction(
        (n) => document.querySelectorAll('.feed-card--pin').length > n,
        n0,
      );
      assert.equal(await page.evaluate(() => window.__mark.isConnected), true); // la prima card è la stessa
      void firstEl;
    });
    await test('alla fine tutti gli elementi (33 = 30 + 3 salvati; la fonte spenta no) e il pulsante sparisce', async () => {
      for (let i = 0; i < 6; i++) {
        await scrollTo(page, 100000);
        await page.waitForTimeout(250);
      }
      assert.equal(await cards(page).count(), 33);
      assert.equal(await page.locator('[data-more-box]').isHidden(), true);
      await scrollTo(page, 0);
    });
    await test('filtro per tipologia: pillola premuta (aria-pressed), contatori, solo quella tipologia', async () => {
      await page.click('button.pill[data-type=music]');
      assert.equal(
        await page.locator('button.pill[data-type=music]').getAttribute('aria-pressed'),
        'true',
      );
      assert.equal(
        await page.locator('button.pill[data-type=""]').getAttribute('aria-pressed'),
        'false',
      );
      const types = await cards(page).evaluateAll((cs) => [
        ...new Set(cs.map((c) => c.dataset.type)),
      ]);
      assert.deepEqual(types, ['music']);
      const label = await page.locator('button.pill[data-type=music]').innerText();
      const n = Number(/\((\d+)\)/.exec(label)[1]);
      assert.equal(await cards(page).count(), n);
      await page.click('button.pill[data-type=""]');
    });
    await test('menu per fonte, e «Solo salvati» si somma ai filtri', async () => {
      await page.selectOption('[data-source-filter]', { label: 'DW 中文' });
      assert.equal(await page.locator('article.feed-card--pin[data-saved]').count(), 0);
      assert.match(await cards(page).first().locator('.feed-meta').innerText(), /DW 中文/);
      await page.selectOption('[data-source-filter]', '');
      await page.click('[data-only-saved]');
      assert.equal(await page.locator('[data-only-saved]').getAttribute('aria-pressed'), 'true');
      assert.equal(await cards(page).count(), 3);
      await page.click('button.pill[data-type=text]');
      assert.deepEqual(await cardTitles(page), ['没有路径的文章']);
      await page.click('button.pill[data-type=""]');
      await page.click('[data-only-saved]');
      assert.equal(await page.locator('[data-only-saved]').getAttribute('aria-pressed'), 'false');
    });
    await test('nessun risultato con i filtri: messaggio, non pagina vuota', async () => {
      await page.click('[data-only-saved]');
      await page.click('button.pill[data-type=blog]').catch(() => {}); // nessun salvato blog: la pillola potrebbe non esserci
      if ((await page.locator('button.pill[data-type=blog]').count()) === 0) {
        await page.selectOption('[data-source-filter]', { label: 'DW 中文' });
        assert.match(
          await page.locator('[data-list]').innerText(),
          /Nessun elemento con questi filtri/,
        );
        await page.selectOption('[data-source-filter]', '');
      }
      await page.click('[data-only-saved]');
    });
    await context.close();
  }

  for (const [name, vp] of [
    ['Telefono 390×844', { width: 390, height: 844 }],
    ['Tablet verticale 834×1112', { width: 834, height: 1112 }],
    ['Tablet orizzontale 1180×820', { width: 1180, height: 820 }],
  ]) {
    console.log(`Apertura e ritorno: ${name}`);
    const { context, page } = await open(browser, vp);
    // Porta in vista un articolo della seconda pagina.
    await test('apre un articolo dentro l’app e «‹ Feed» torna alla STESSA posizione di scorrimento', async () => {
      await scrollTo(page, 100000);
      await page.waitForFunction(() => document.querySelectorAll('.feed-card--pin').length > 12);
      await page.waitForTimeout(300);
      await scrollTo(page, 700);
      const y0 = await scrollY(page);
      assert.ok(y0 >= 500, `y0=${y0}`);
      const link = await page.evaluate(() => {
        // la card più vicina al centro dello schermo che sia un articolo (non video/salvato)
        const mid = innerHeight / 2;
        // il titolo deve stare tutto in vista, lontano dalla barra in basso: Playwright non deve scorrere per cliccarlo
        const visible = (c) => {
          const r = c.querySelector('.feed-title a').getBoundingClientRect();
          return r.top > 120 && r.bottom < innerHeight - 120;
        };
        const cs = [...document.querySelectorAll('.feed-card--pin:not([data-saved])')].filter(
          (c) => c.dataset.type !== 'video' && visible(c),
        );
        cs.sort(
          (a, b) =>
            Math.abs(a.getBoundingClientRect().top - mid) -
            Math.abs(b.getBoundingClientRect().top - mid),
        );
        const a = cs[0].querySelector('.feed-title a');
        return { title: a.textContent, href: a.getAttribute('href') };
      });
      await page.locator('.feed-title a', { hasText: link.title }).first().click();
      await page.waitForSelector('[data-testid=detail]');
      assert.equal(new URL(page.url()).hash, link.href);
      assert.equal(await page.locator('#feed-home').isHidden(), true);
      assert.equal(await page.locator('[data-testid=detail] h3').innerText(), link.title);
      assert.equal(await page.locator('[data-open-site]').count(), 1);
      assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'H3'); // focus sul titolo
      await page.click('[data-testid=detail] [data-go=home]');
      await page.waitForSelector('#feed-home', { state: 'visible' });
      const y1 = await scrollY(page);
      assert.ok(Math.abs(y1 - y0) <= 2, `prima ${y0}, dopo ${y1}`);
      assert.equal(new URL(page.url()).hash, '#feed');
      assert.equal(await page.title(), 'Feed · Interactive Hanzi');
    });
    await test('il tasto Indietro del browser dal dettaglio riporta alla stessa posizione, con le pagine già caricate', async () => {
      const n0 = await cards(page).count();
      const target = page.locator('.feed-card--pin:not([data-saved]) .feed-title a').nth(5);
      await target.scrollIntoViewIfNeeded();
      const y0 = await scrollY(page);
      await target.click();
      await page.waitForSelector('[data-testid=detail]');
      await page.goBack();
      await page.waitForSelector('#feed-home', { state: 'visible' });
      assert.equal(await cards(page).count(), n0);
      assert.ok(
        Math.abs((await scrollY(page)) - y0) <= 140,
        `prima ${y0}, dopo ${await scrollY(page)}`,
      );
    });
    await test('il dettaglio può essere riaperto da indirizzo e, se l’elemento non c’è più, lo dice', async () => {
      await page.goto(PAGE + '#contenuto/it4');
      await page.waitForSelector('[data-testid=detail]');
      assert.match(await page.title(), /· Interactive Hanzi$/);
      await page.goto(PAGE + '#contenuto/non-esiste');
      assert.match(await page.locator('[data-testid=detail]').innerText(), /Contenuto non trovato/);
      await page.click('[data-testid=detail] [data-go=home]');
      await page.waitForSelector('.feed-card--pin');
    });
    await context.close();
  }

  console.log('Video e incorporamento (1180×820)');
  {
    const { context, page } = await open(browser, { width: 1180, height: 820 });
    await test('video YouTube: la card apre il lettore dentro l’app; il titolo resta quello della card', async () => {
      await page.locator('.feed-title a', { hasText: '我们去喝茶吧' }).click();
      await page.waitForSelector('[data-testid=reader]');
      assert.equal(new URL(page.url()).hash, `#leggi/yt-${YT}`);
      assert.match(await page.locator('.reader-titles .title').innerText(), /我们去喝茶吧/);
      await page.click('.reader-head [data-go=home]:visible');
      await page.waitForSelector('#feed-home', { state: 'visible' });
    });
    await test('video non incorporabile (indirizzo non YouTube): dettaglio con avviso e «Apri sul sito»', async () => {
      await page.locator('.feed-title a', { hasText: '不能嵌入的视频' }).click();
      await page.waitForSelector('[data-testid=detail]');
      assert.match(
        await page.locator('[data-embed-note]').innerText(),
        /non si può incorporare.*guardalo o ascoltalo sul sito/,
      );
      assert.equal(await page.locator('[data-open-site]').getAttribute('target'), '_blank');
      assert.equal(await page.locator('[data-testid=reader]').isVisible(), false);
      await page.click('[data-testid=detail] [data-go=home]');
    });
    await test('salvato non incorporabile: il lettore offre il collegamento esterno invece del player', async () => {
      await page.locator('.feed-title a', { hasText: '外部视频' }).click();
      await page.waitForSelector('[data-testid=reader]');
      assert.equal(new URL(page.url()).hash, '#leggi/demo-esterno');
      assert.ok((await page.locator('.reader-external a[href]').count()) >= 1);
      await page.click('.reader-head [data-go=home]:visible');
      await page.waitForSelector('#feed-home', { state: 'visible' });
    });
    await test('salvato senza rotta del lettore: dettaglio con «Apri sul sito»', async () => {
      await page.locator('.feed-title a', { hasText: '没有路径的文章' }).click();
      await page.waitForSelector('[data-testid=detail]');
      assert.equal(
        await page.locator('[data-open-site]').getAttribute('href'),
        'https://example.org/t',
      );
      assert.match(await page.locator('[data-testid=detail] .feed-meta').innerText(), /Salvato/);
      await page.click('[data-testid=detail] [data-go=home]');
    });
    await test('«Aggiungi alle bozze» dal dettaglio', async () => {
      await openCardTitle(page, '不能嵌入的视频'); // già aperto prima: sta in «Recenti»
      await page.waitForSelector('[data-testid=detail]');
      await page.getByRole('button', { name: /Aggiungi alle bozze/ }).click();
      await page.waitForFunction(() =>
        /bozze/i.test(document.querySelector('[data-testid=detail] [role=status]').textContent),
      );
      const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('ih.library')));
      assert.equal(lib.drafts.length, 1);
      assert.match(lib.drafts[0].text, /不能嵌入的视频/);
      await page.click('[data-testid=detail] [data-go=home]');
    });
    await context.close();
  }

  console.log('Accessibilità WCAG 2.2 AA (axe-core)');
  for (const theme of ['dark', 'light']) {
    for (const [name, vp] of [
      ['telefono', { width: 390, height: 844 }],
      ['tablet orizzontale', { width: 1180, height: 820 }],
    ]) {
      const { context, page } = await open(browser, vp);
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
      await test(`bacheca, ${theme} ${name}: nessuna violazione`, async () => {
        await page.waitForFunction(
          () => document.querySelector('.feed-card--pin [data-py]').textContent,
        );
        await page.waitForTimeout(600); // axe legge i colori a metà transizione del tema
        assert.deepEqual(await axeScan(page), []);
      });
      await test(`dettaglio, ${theme} ${name}: nessuna violazione`, async () => {
        await page.goto(PAGE + '#contenuto/it4');
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
        await page.waitForSelector('[data-testid=detail]');
        assert.deepEqual(await axeScan(page), []);
      });
      await context.close();
    }
  }

  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.error(`\n${problems.length} problemi:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
})();
