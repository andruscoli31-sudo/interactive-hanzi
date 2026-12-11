/* global axe */
// Test end-to-end del testo selezionabile degli articoli (rettifica FASE 2): tap su card → dettaglio interno con il testo
// letto dalla pagina (funzione `feed` reale, siti simulati), parola → pannello (dal basso su telefono, a destra da 1100 px),
// «Aggiungi alle bozze», selezione di una frase → «Invia alle bozze» + toast, pinyin, sito che non consente il testo,
// errore con «Riprova», tastiera e axe-core. npm run e2e:article
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const FN = 'https://fn.test/feed';
const problems = [];
let passed = 0;

const OK_URL = 'https://news.example.cn/a/ok';
const NOARCH_URL = 'https://news.example.cn/a/noarchive';
const DOWN_URL = 'https://news.example.cn/a/down';
const S1 = '今天天气很好，我们一起去公园散步。';
const S2 = '公园里有很多人，孩子们在玩。';
const PAGES = {
  [OK_URL]: `<html lang="zh-CN"><head><title>今天天气很好</title><meta property="og:site_name" content="示例报"></head><body>
    <nav><p>首页 新闻 体育</p></nav><article><p>${S1}</p><p>${S2}</p><p>他说：“明天也去。”</p></article>
    <footer><p>版权所有 示例报</p></footer></body></html>`,
  [NOARCH_URL]: `<html lang="zh-CN"><head><title>受限文章</title><meta name="robots" content="noarchive"></head>
    <body><article><p>这是一段不能被复制到别处的完整正文内容。</p></article></body></html>`,
  [DOWN_URL]: `<html lang="zh-CN"><head><title>重试文章</title></head><body><article><p>重试之后才能看到的正文内容。</p></article></body></html>`,
};
const T0 = Date.parse('2026-12-10T09:00:00Z');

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
  const item = (id, title, url, excerpt, i) => ({
    id,
    source_id: 's1',
    type: 'news',
    title,
    url,
    canonical_url: url,
    excerpt,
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
  });
  return {
    sources: [{ ...base, id: 's1', title: '示例报', url: 'https://news.example.cn/rss' }],
    items: [
      item('ok', '今天天气很好', OK_URL, '今天天气很好，我们一起去公园散步。', 0),
      item('noarch', '受限文章', NOARCH_URL, '这是受限文章的简短摘要。', 1),
      item('down', '重试文章', DOWN_URL, '这是重试文章的简短摘要。', 2),
    ],
  };
};

async function installBackend(context, state) {
  const { handleRequest } = await import(
    path.join(ROOT, 'supabase/functions/_shared/feed-core.js')
  );
  const deps = {
    allowedOrigins: [ORIGIN],
    cacheTtlMs: 0,
    XMLParser: (await import('fast-xml-parser')).XMLParser,
    fetchFn: async (url) => {
      if (url === DOWN_URL && state.down) return new Response('boom', { status: 500 });
      const html = PAGES[url];
      if (!html) return new Response('no', { status: 404 });
      return new Response(html, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  };
  await context.route(`${FN}**`, async (route) => {
    const r = route.request();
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
}

async function open(browser, vp, state = { down: false }) {
  const context = await browser.newContext({ viewport: vp });
  await serve(context);
  await context.addInitScript(
    ([cfg, feed]) => {
      window.__IH_CONFIG__ = cfg;
      if (!localStorage.getItem('ih.feed')) localStorage.setItem('ih.feed', JSON.stringify(feed));
    },
    [{ feedUrl: FN, anonKey: 'anon-di-prova' }, feedData()],
  );
  await installBackend(context, state);
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_TUNNEL/.test(m.text()))
      problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(`${PAGE}#feed`);
  await page.waitForSelector('.feed-card--pin');
  return { context, page, state };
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

const openArticle = async (page, title) => {
  await page.locator('.feed-title a', { hasText: title }).click();
  await page.waitForSelector('[data-testid=detail]');
};
// Testo cinese dell'articolo senza i pinyin (innerText li metterebbe tra le parole).
const zhText = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('.article-text')?.cloneNode(true);
    c?.querySelectorAll('.word-py').forEach((n) => n.remove());
    return c?.textContent ?? '';
  });
const lib = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ih.library') ?? '{}'));
const selectSentence = (page, index = 0) =>
  page.evaluate((i) => {
    const s = document.querySelectorAll('.art-sent')[i];
    const r = document.createRange();
    r.selectNodeContents(s);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    return s.dataset.cue;
  }, index);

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

  for (const [name, vp, desktop] of [
    ['Telefono 390×844', { width: 390, height: 844 }, false],
    ['Tablet orizzontale 1180×820', { width: 1180, height: 820 }, true],
  ]) {
    console.log(name);
    const { context, page } = await open(browser, vp);

    await test('tap sulla card → dettaglio interno con il testo dell’articolo (senza menu né piè di pagina)', async () => {
      await openArticle(page, '今天天气很好');
      await page.waitForSelector('[data-testid=article] .word');
      assert.match(new URL(page.url()).hash, /^#contenuto\//);
      const paras = await page.locator('.article-p').allInnerTexts();
      assert.equal(paras.length, 3);
      assert.ok(!(await zhText(page)).includes('版权所有'));
      assert.match(
        await page.locator('[data-embed-note]').innerText(),
        /Testo letto dalla pagina originale/,
      );
      assert.equal(await page.locator('[data-open-site]').getAttribute('target'), '_blank');
    });

    await test('pinyin sopra le parole; il pulsante lo nasconde e il testo resta selezionabile', async () => {
      assert.equal(await page.locator('.article-text .word-py').first().isVisible(), true);
      await page.click('#pinyin-toggle');
      assert.equal(await page.locator('.article-text .word-py').first().isVisible(), false);
      await selectSentence(page, 0);
      await page.waitForSelector('.sel-pop:not([hidden])');
      await page.evaluate(() => getSelection().removeAllRanges());
      await page.click('#pinyin-toggle');
      assert.equal(await page.locator('.article-text .word-py').first().isVisible(), true);
    });

    await test('tap su una parola → pannello con pinyin, significati e attribuzione; la pagina non scorre', async () => {
      const y0 = await page.evaluate(() =>
        matchMedia('(min-width: 1100px)').matches
          ? document.querySelector('[data-panel=feed]').scrollTop
          : scrollY,
      );
      await page.locator('.article-text .word', { hasText: '公园' }).first().click();
      await page.waitForSelector('[data-testid=lex-pinyin]');
      assert.equal(await page.locator('.app').getAttribute('data-lex'), 'open');
      assert.match(await page.locator('[data-testid=lex-pinyin]').innerText(), /gōngyuán/);
      assert.match(await page.locator('[data-testid=lex-meaning]').innerText(), /park/);
      assert.equal(
        await page
          .locator('.attribution, [href*="cc-cedict"], a:has-text("CC-CEDICT")')
          .first()
          .isVisible(),
        true,
      );
      await page.waitForTimeout(600); // fine dell'animazione del foglio
      const box = await page.locator('[data-panel=approfondimento]').boundingBox();
      if (desktop) assert.ok(box.x > vp.width / 2, `pannello a destra: x=${box.x}`);
      else {
        const nav = await page.locator('.app-nav').boundingBox();
        assert.ok(
          box.y > vp.height / 2 && box.y + box.height <= nav.y + 1,
          `foglio dal basso: ${JSON.stringify(box)}`,
        );
      }
      const y1 = await page.evaluate(() =>
        matchMedia('(min-width: 1100px)').matches
          ? document.querySelector('[data-panel=feed]').scrollTop
          : scrollY,
      );
      assert.ok(Math.abs(y1 - y0) <= 2, `scorrimento ${y0} → ${y1}`);
    });

    await test('«Aggiungi alle bozze» dal pannello: parola con frase e fonte; compare in Raccolte › Bozze', async () => {
      await page.locator('[data-add-draft]').click();
      await page.waitForFunction(async () => {
        const l = JSON.parse(localStorage.getItem('ih.library') ?? '{}');
        return (l.drafts ?? []).length === 1;
      });
      const l = await lib(page);
      assert.equal(l.drafts[0].kind, 'word');
      const content = l.contents.find((c) => c.id === l.drafts[0].content_id);
      assert.equal(content.url, OK_URL);
      assert.equal(content.title, '今天天气很好');
      await page.locator('[data-add-hanzi]').click(); // salvataggio con contesto, idempotente
      await page.locator('[data-add-hanzi]').click();
      const after = await lib(page);
      assert.equal(after.saves.length, 1);
      assert.equal(after.occurrences.filter((o) => o.sentence === S1).length, 1);
      await page.locator('[data-lex-close]').click();
      assert.equal(await page.locator('.app').getAttribute('data-lex'), 'closed');
    });

    await test('selezione di una frase → pop-up «Invia alle bozze» → toast che sparisce da solo', async () => {
      await selectSentence(page, 1);
      await page.waitForSelector('.sel-pop:not([hidden])');
      const pop = await page.locator('.sel-pop').boundingBox();
      assert.ok(
        pop.x >= 0 && pop.x + pop.width <= vp.width,
        `pop-up nello schermo: ${JSON.stringify(pop)}`,
      );
      await page.click('[data-send-draft]');
      await page.waitForSelector('.article-toasts .toast');
      const toast = await page.locator('.article-toasts .toast').boundingBox();
      const nav = desktop ? null : await page.locator('.app-nav').boundingBox();
      if (nav) assert.ok(toast.y + toast.height <= nav.y, 'il toast non copre la barra');
      assert.match(await page.locator('.article-toasts').innerText(), /bozze/i);
      const l = await lib(page);
      const d = l.drafts.find((x) => x.kind === 'sentence');
      assert.equal(d.text, S2);
      assert.equal(l.contents.find((c) => c.id === d.content_id).url, OK_URL);
      assert.equal(await page.locator('.sel-pop').isHidden(), true);
      await page.waitForSelector('.article-toasts .toast', { state: 'detached', timeout: 6000 });
    });

    await test('la stessa frase non si duplica nelle bozze', async () => {
      await selectSentence(page, 1);
      await page.waitForSelector('.sel-pop:not([hidden])');
      await page.click('[data-send-draft]');
      await page.waitForSelector('.article-toasts .toast');
      assert.match(await page.locator('.article-toasts').innerText(), /Già nelle bozze/);
      assert.equal((await lib(page)).drafts.filter((x) => x.kind === 'sentence').length, 1);
    });

    await test('bozze presenti in Raccolte', async () => {
      await page.goto(`${PAGE}#raccolte`);
      await page.waitForSelector('#library-app .lib-tabs');
      await page.getByRole('button', { name: 'Bozze', exact: true }).first().click();
      const t = await page.locator('#library-app').innerText();
      assert.match(t, /公园/);
      assert.match(t, /公园里有很多人/);
    });

    await context.close();
  }

  console.log('Tastiera e accessibilità');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    await openArticle(page, '今天天气很好');
    await page.waitForSelector('.article-text .word');
    await test('le parole si raggiungono da tastiera: un solo punto di tabulazione, frecce e Invio', async () => {
      assert.equal(await page.locator('.article-text .word[tabindex="0"]').count(), 1);
      await page.locator('.article-text .word[tabindex="0"]').focus();
      const first = await page.evaluate(() => document.activeElement.textContent);
      await page.keyboard.press('ArrowRight');
      const second = await page.evaluate(() => document.activeElement.textContent);
      assert.notEqual(first, second);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-testid=lex-pinyin]');
      assert.equal(await page.locator('.article-text .word[aria-pressed=true]').count(), 1);
      await page.keyboard.press('Escape');
    });
    await test('axe-core: articolo con testo, pannello aperto', async () => {
      await page.locator('.article-text .word').first().click();
      await page.waitForSelector('[data-testid=lex-pinyin]');
      await page.waitForTimeout(600); // l'animazione del foglio (opacità) falserebbe il calcolo del contrasto
      assert.deepEqual(await axeScan(page), []);
    });
    await context.close();
  }

  console.log('Casi limite');
  {
    const { context, page, state } = await open(
      browser,
      { width: 390, height: 844 },
      { down: true },
    );
    await test('il sito non consente il testo: estratto selezionabile, messaggio chiaro, «Apri sul sito», nessun testo intero', async () => {
      await openArticle(page, '受限文章');
      await page.waitForSelector('[data-testid=article-fallback]');
      assert.match(
        await page.locator('[data-testid=article-fallback]').innerText(),
        /non consente/,
      );
      assert.equal(await page.locator('[data-retry]').count(), 0);
      assert.equal(await page.locator('[data-open-site]').getAttribute('href'), NOARCH_URL);
      const text = await zhText(page);
      assert.ok(text.includes('摘要'));
      assert.ok(!text.includes('完整正文'));
      assert.ok((await page.locator('.article-text .word').count()) > 0);
      assert.deepEqual(await axeScan(page), []);
      await page.click('[data-testid=article-fallback] [data-go=home]');
      await page.waitForSelector('#feed-home', { state: 'visible' });
    });
    await test('errore di rete: messaggio, «Riprova» e «Torna al Feed»; al secondo tentativo compare il testo', async () => {
      await openArticle(page, '重试文章');
      await page.waitForSelector('[data-testid=article-fallback] [data-retry]');
      assert.equal(await page.locator('[data-testid=article-fallback] [data-go=home]').count(), 1);
      state.down = false;
      await page.click('[data-retry]');
      await page.waitForFunction(() =>
        [...(document.querySelector('.article-text')?.querySelectorAll('.word-zh') ?? [])]
          .map((n) => n.textContent)
          .join('')
          .includes('重试之后'),
      );
      assert.equal(await page.locator('[data-testid=article-fallback]').count(), 0);
    });
    await test('con il testo già letto, riaprendo l’articolo non serve la rete (cache sul dispositivo)', async () => {
      await page.click('[data-testid=detail] [data-go=home]');
      await page.waitForSelector('#feed-home', { state: 'visible' });
      await context.setOffline(true);
      await openArticle(page, '重试文章');
      await page.waitForFunction(() =>
        [...(document.querySelector('.article-text')?.querySelectorAll('.word-zh') ?? [])]
          .map((n) => n.textContent)
          .join('')
          .includes('重试之后'),
      );
      await context.setOffline(false);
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
