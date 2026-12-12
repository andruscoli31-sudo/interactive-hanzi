/* global axe */
// Test end-to-end della rotazione del Feed: un contenuto aperto esce dal Feed principale ed entra in «Recenti»,
// resta fuori per il periodo di raffreddamento (Impostazioni › Contenuti) e poi torna in coda. Dati nel dispositivo
// (nessuna rete). Le date passate sono nell'archivio `ih.opened` (nessun orologio simulato nel browser). npm run e2e:rotation
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const DAY = 86_400_000;
const problems = [];
let passed = 0;

const T0 = Date.parse('2026-12-10T09:00:00Z');
const TYPES = ['news', 'video', 'blog'];
const url = (i) => `https://site.example/${i}`;

/** 9 elementi di 2 fonti; tipologie a rotazione (news, video, blog); nessun video YouTube (nessuna rete). */
function dataset() {
  const sources = [
    ['s1', 'BBC 中文'],
    ['s2', 'DW 中文'],
  ].map(([id, title]) => ({
    id,
    kind: 'rss',
    title,
    url: `https://x.example/${id}`,
    category: 'news',
    enabled: true,
    last_fetched_at: Date.now(),
    metadata: {},
    version: 1,
    created_at: 1,
    updated_at: 1,
    deleted_at: null,
  }));
  const items = Array.from({ length: 9 }, (_, i) => ({
    id: `it${i}`,
    source_id: i % 2 ? 's2' : 's1',
    type: TYPES[i % 3],
    title: `第${i}条：新闻很好`,
    url: url(i),
    canonical_url: url(i),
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
  }));
  return { sources, items };
}

/** `opened` = { <indice elemento>: giorni fa } → archivio `ih.opened` con le date passate. */
const openedSeed = (agoDays) => ({
  v: 1,
  entries: Object.fromEntries(
    Object.entries(agoDays).map(([i, d]) => {
      const t = Date.now() - d * DAY;
      return [`u:${url(i)}`, { first_opened_at: t, last_opened_at: t, count: 1 }];
    }),
  ),
});

async function open(browser, vp, { opened = null, hash = '#feed' } = {}) {
  const context = await browser.newContext({ viewport: vp });
  await serve(context);
  await context.addInitScript(
    ([feed, op]) => {
      if (!localStorage.getItem('ih.feed')) {
        localStorage.setItem('ih.feed', JSON.stringify(feed));
        if (op) localStorage.setItem('ih.opened', JSON.stringify(op));
      }
      window.__IH_CONFIG__ = { feedUrl: '', anonKey: '', supabaseUrl: '' };
    },
    [dataset(), opened ? openedSeed(opened) : null],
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

// Id delle card mostrate, in ordine di indice (per sapere COSA c'è, non in che ordine).
const ids = async (page) =>
  (await page.locator('.feed-card--pin').evaluateAll((a) => a.map((x) => x.dataset.id))).sort(
    (a, b) => Number(a.slice(2)) - Number(b.slice(2)),
  );
// Id nell'ordine dell'elenco: la bacheca riempie le colonne dall'alto, quindi si ordina per posizione (riga, poi colonna).
const order = (page) =>
  page.locator('.feed-card--pin').evaluateAll((cs) =>
    cs
      .map((c) => ({ id: c.dataset.id, r: c.getBoundingClientRect() }))
      .sort((a, b) => Math.round(a.r.top) - Math.round(b.r.top) || a.r.left - b.r.left)
      .map((x) => x.id),
  );
const view = (page, name) => page.click(`button[data-view="${name}"]`);
const pill = (page, name) => page.locator(`button[data-view="${name}"]`).textContent();
const openCard = async (page, id) => {
  await page.click(`.feed-card--pin[data-id="${id}"] .feed-title a`);
  await page.waitForSelector('[data-testid=detail]');
};
const back = (page) => page.click('[data-testid=detail] [data-go=home]');

async function axeScan(page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return r.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
    );
  });
}

(async () => {
  const browser = await chromium.launch();

  for (const [name, vp] of [
    ['Telefono 390×844', { width: 390, height: 844 }],
    ['Tablet orizzontale 1180×820', { width: 1180, height: 820 }],
  ]) {
    console.log(`Apri → torna al Feed → sparito dal Feed, comparso in Recenti: ${name}`);
    {
      const { context, page } = await open(browser, vp);
      const before = await page.evaluate(() => localStorage.getItem('ih.feed'));
      const lib = await page.evaluate(() => localStorage.getItem('ih.library'));

      await test('all’inizio: 9 contenuti nel Feed, «Recenti (0)» e messaggio chiaro', async () => {
        assert.equal((await ids(page)).length, 9);
        assert.equal(await pill(page, 'recent'), 'Recenti (0)');
        assert.equal(
          await page.locator('button[data-view=feed]').getAttribute('aria-pressed'),
          'true',
        );
        await view(page, 'recent');
        assert.match(
          await page.locator('[data-list]').textContent(),
          /Non hai ancora aperto nessun contenuto/,
        );
        await view(page, 'feed');
      });

      await test('apro un contenuto e torno al Feed: non c’è più nel Feed principale', async () => {
        await openCard(page, 'it3');
        await back(page);
        await page.waitForSelector('.feed-card--pin');
        const now = await ids(page);
        assert.equal(now.length, 8);
        assert.ok(!now.includes('it3'), 'it3 dovrebbe essere uscito dal Feed');
      });

      await test('compare in Recenti, con la data di apertura scritta', async () => {
        assert.equal(await pill(page, 'recent'), 'Recenti (1)');
        await view(page, 'recent');
        assert.deepEqual(await ids(page), ['it3']);
        assert.match(await page.locator('[data-opened]').textContent(), /Aperto il .*\d{4}/);
        assert.equal(
          await page.locator('button[data-view=recent]').getAttribute('aria-pressed'),
          'true',
        );
      });

      await test('lo stato resta dopo il ricaricamento della pagina', async () => {
        await page.reload();
        await page.waitForSelector('.feed-card--pin');
        assert.ok(!(await ids(page)).includes('it3'));
        assert.equal(await pill(page, 'recent'), 'Recenti (1)');
      });

      await test('ultima apertura per prima in Recenti', async () => {
        await view(page, 'feed');
        await openCard(page, 'it1');
        await back(page);
        await page.waitForSelector('.feed-card--pin');
        await openCard(page, 'it6');
        await back(page);
        await page.waitForSelector('.feed-card--pin');
        await view(page, 'recent');
        assert.deepEqual(await order(page), ['it6', 'it1', 'it3']);
      });

      await test('filtri per tipologia e fonte in Recenti, come nel Feed', async () => {
        // it6 = news/s1, it1 = video/s2, it3 = news/s2 (TYPES[i%3]: 0 news, 1 video, 2 blog; fonte: pari s1, dispari s2)
        await page.click('button[data-type="video"]');
        assert.deepEqual(await ids(page), ['it1']);
        await page.click('button[data-type=""]');
        await page.selectOption('[data-source-filter]', 's1');
        assert.deepEqual(await ids(page), ['it6']);
        await page.selectOption('[data-source-filter]', '');
        assert.equal((await ids(page)).length, 3);
      });

      await test('i filtri valgono anche nel Feed principale e i contatori seguono la vista', async () => {
        await view(page, 'feed');
        const total = await page.locator('button[data-type=""]').textContent();
        assert.match(total, /Tutto \(6\)/);
        await page.click('button[data-type="news"]');
        for (const c of await ids(page)) assert.ok(!['it3', 'it6'].includes(c));
        await page.click('button[data-type=""]');
      });

      await test('l’apertura non modifica gli elementi del Feed né la libreria condivisa', async () => {
        assert.equal(await page.evaluate(() => localStorage.getItem('ih.feed')), before);
        assert.equal(await page.evaluate(() => localStorage.getItem('ih.library')), lib);
      });
      await context.close();
    }
  }

  console.log('Raffreddamento scaduto e impostazione');
  {
    // it0 aperto 3 giorni fa, it2 aperto 20 giorni fa: con 14 giorni it0 è fuori dal Feed, it2 è tornato in coda.
    const { context, page } = await open(
      browser,
      { width: 390, height: 844 },
      { opened: { 0: 3, 2: 20 } },
    );
    await test('aperto da 3 giorni: fuori dal Feed; aperto da 20 giorni: torna in coda (e resta in Recenti)', async () => {
      const feed = await order(page);
      assert.ok(!feed.includes('it0'));
      assert.equal(feed.at(-1), 'it2', 'dopo tutti i mai aperti');
      assert.match(
        await page.locator('.feed-card--pin[data-id=it2] [data-opened]').textContent(),
        /Già aperto il/,
      );
      assert.equal(await pill(page, 'recent'), 'Recenti (2)');
      await view(page, 'recent');
      assert.deepEqual(await order(page), ['it0', 'it2']);
      await view(page, 'feed');
    });

    await test('Impostazioni › Contenuti: il periodo è un valore scelto (14 giorni di partenza)', async () => {
      await page.goto(PAGE + '#impostazioni');
      const on = page.locator('[data-setting="cooldown"][aria-pressed="true"]');
      assert.equal(await on.getAttribute('data-value'), '14');
      assert.match(
        await page.locator('[data-setting="cooldown"][data-value="30"]').textContent(),
        /30 giorni/,
      );
    });

    await test('3 giorni: l’elemento aperto 3 giorni fa torna in coda; 30 giorni: it2 resta fuori', async () => {
      await page.click('[data-setting="cooldown"][data-value="3"]');
      await page.goto(PAGE + '#feed');
      await page.waitForSelector('.feed-card--pin');
      const feed = await order(page);
      assert.deepEqual(
        feed.slice(-2),
        ['it2', 'it0'],
        'scaduti: l’apertura più lontana per prima, in coda',
      );
      assert.equal(feed.length, 9);
      await page.goto(PAGE + '#impostazioni');
      await page.click('[data-setting="cooldown"][data-value="30"]');
      await page.goto(PAGE + '#feed');
      await page.waitForSelector('.feed-card--pin');
      const feed30 = await ids(page);
      assert.ok(!feed30.includes('it0') && !feed30.includes('it2'));
      assert.equal(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem('ih.settings')).settings.content.cooldownDays,
        ),
        30,
      );
    });
    await context.close();
  }

  console.log('Accessibilità WCAG 2.2 AA (axe-core)');
  for (const theme of ['dark', 'light']) {
    const { context, page } = await open(
      browser,
      { width: 390, height: 844 },
      { opened: { 0: 3, 2: 20 } },
    );
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    await test(`Feed e Recenti, ${theme}: nessuna violazione`, async () => {
      await page.waitForFunction(
        () => document.querySelector('.feed-card--pin [data-py]').textContent,
      );
      assert.deepEqual(await axeScan(page), []);
      await view(page, 'recent');
      assert.deepEqual(await axeScan(page), []);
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
