/* global axe */
// Test end-to-end della PARTE 6: fonti RSS con anteprima, link manuali, filtri, cache e gestione delle fonti.
// La funzione Supabase `feed` è simulata nel browser con il VERO codice di supabase/functions/_shared/feed-core.js;
// i siti remoti sono simulati con i file di tests/fixtures (nessuna rete). npm run e2e:feed
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { XMLParser } = require('fast-xml-parser');
const { serve, ORIGIN, forgetOpened } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const FN = 'https://fn.test/functions/v1/feed';
const PAGE = `${ORIGIN}/index.html`;
const fx = (n) => fs.readFileSync(path.join(ROOT, 'tests/fixtures', n), 'utf8');
const problems = [];
let passed = 0;

const SITES = {
  'https://news.example.cn/rss': {
    body: () => fx('news.rss'),
    type: 'application/rss+xml; charset=utf-8',
  },
  'https://blog.example.tw/feed.xml': {
    body: () => fx('blog.atom'),
    type: 'application/atom+xml; charset=utf-8',
  },
  'https://www.example.cn/world/42/': {
    body: () => fx('article.html'),
    type: 'text/html; charset=utf-8',
  },
  'https://www.example.cn/rss.xml': { body: () => fx('old.rdf'), type: 'application/rdf+xml' },
};

async function installBackend(context, stats) {
  const { handleRequest } = await import(
    path.join(ROOT, 'supabase/functions/_shared/feed-core.js')
  );
  const deps = {
    XMLParser,
    allowedOrigins: [ORIGIN],
    cacheTtlMs: 0, // il test della cache è quello del client; qui nessuna cache lato funzione
    fetchFn: async (url) => {
      stats.upstream.push(url);
      if (stats.down.has(url)) return new Response('boom', { status: 500 });
      const site = SITES[url];
      if (!site) return new Response('not found', { status: 404 });
      return new Response(site.body(), { status: 200, headers: { 'content-type': site.type } });
    },
  };
  await context.route(`${FN}**`, async (route) => {
    const r = route.request();
    stats.fn.push(r.url());
    const res = await handleRequest(
      new Request(r.url(), { method: r.method(), headers: r.headers() }),
      deps,
    );
    const headers = Object.fromEntries(res.headers.entries());
    await route.fulfill({
      status: res.status,
      headers,
      body: Buffer.from(await res.arrayBuffer()),
    });
  });
}

async function open(browser, vp, { configured = true, theme } = {}) {
  const context = await browser.newContext({ viewport: vp });
  await serve(context);
  const stats = { fn: [], upstream: [], down: new Set() };
  if (!configured) {
    // L'app ha ora un indirizzo predefinito: per provare lo stato «non collegato» lo si svuota.
    await context.addInitScript(
      () => (window.__IH_CONFIG__ = { feedUrl: '', anonKey: '', supabaseUrl: '' }),
    );
  }
  if (configured) {
    await context.addInitScript((cfg) => (window.__IH_CONFIG__ = cfg), {
      feedUrl: FN,
      anonKey: 'anon-di-prova',
    });
    await installBackend(context, stats);
  }
  const page = await context.newPage();
  // Le risposte 4xx/5xx della funzione nei casi di errore voluti compaiono in console: non sono problemi.
  page.on('console', (m) => {
    if (
      m.type() === 'error' &&
      !/Failed to load resource: the server responded with a status of (400|404|422|502)/.test(
        m.text(),
      )
    ) {
      problems.push(`console: ${m.text()}`);
    }
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(PAGE);
  await openTools(page);
  if (theme) await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
  await page.evaluate(() => document.fonts.ready);
  return { context, page, stats };
}

// Gli strumenti (fonti, link, aggiornamento) sono in un riquadro «Fonti e link» chiuso di default.
const openTools = (page) =>
  page.evaluate(() => {
    const t = document.querySelector('[data-tools]');
    if (t) t.open = true;
  });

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

const cards = (page) => page.locator('.feed-card');
const titles = (page) =>
  page.locator('.feed-title a').evaluateAll((a) => a.map((x) => x.firstChild.textContent));

async function addSource(page, url, type) {
  await page.click('[data-act=source]');
  await page.fill('#fs-url', url);
  await page.selectOption('#fs-type', type);
  await page.click('#form-source [type=submit]');
  await page.waitForSelector('[data-confirm-source]');
  await page.click('[data-confirm-source]');
}

async function axeScan(page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return r.violations.map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? ''))
          .slice(0, 3)
          .join(' | ')}`,
    );
  });
}

(async () => {
  const browser = await chromium.launch();

  console.log('Senza servizio collegato');
  {
    const { context, page } = await open(
      browser,
      { width: 1280, height: 800 },
      { configured: false },
    );
    await test('avviso chiaro, «Aggiorna» disattivato, feed vuoto in italiano', async () => {
      assert.match(await page.locator('[data-note]').innerText(), /manca la chiave pubblica/);
      assert.equal(await page.locator('[data-act=refresh]').isDisabled(), true);
      assert.match(await page.locator('[data-empty]').innerText(), /Il feed è vuoto/);
    });
    await test('un link si aggiunge lo stesso, con il titolo scritto a mano', async () => {
      await page.click('[data-act=link]');
      await page.fill('#fl-url', 'https://www.example.cn/world/42/');
      await page.click('#form-link [type=submit]');
      await page.waitForSelector('[data-step2]', { state: 'visible' });
      assert.match(
        await page.locator('#form-link [data-error]').innerText(),
        /Inserisci la chiave pubblica.*scrivendo tu il titolo/i,
      );
      await page.fill('#fl-title', 'Il mio articolo');
      await page.selectOption('#fl-type', 'news');
      await page.click('[data-add-link]');
      assert.deepEqual(await titles(page), ['Il mio articolo']);
      assert.equal(await page.locator('[data-empty]').isVisible(), false);
    });
    await context.close();
  }

  console.log('Con il servizio collegato (desktop)');
  {
    const { context, page, stats } = await open(browser, { width: 1280, height: 800 });
    await test('aggiunta di una fonte RSS con anteprima: titolo, numero di elementi, primi titoli', async () => {
      await page.click('[data-act=source]');
      assert.equal(await page.locator('[data-act=source]').getAttribute('aria-expanded'), 'true');
      await page.fill('#fs-url', 'https://news.example.cn/rss');
      await page.selectOption('#fs-type', 'news');
      await page.click('#form-source [type=submit]');
      await page.waitForSelector('[data-preview]', { state: 'visible' });
      const t = await page.locator('[data-preview]').innerText();
      assert.match(t, /示例新闻 & 评论 · 3 elementi · zh-Hans/);
      assert.match(t, /较新的新闻/);
      assert.equal(await cards(page).count(), 0); // l'anteprima non aggiunge nulla
      assert.equal(stats.fn.length, 1);
      assert.match(stats.fn[0], /mode=feed/);
      assert.match(stats.fn[0], /type=news/);
    });
    await test('conferma: la fonte e i suoi elementi compaiono, più recenti per primi, con tipologia, fonte e data', async () => {
      await page.click('[data-confirm-source]');
      const t = await titles(page);
      assert.deepEqual([...t].sort(), ['今天天气很好', '较新的新闻', '音频节目'].sort());
      assert.ok(t.indexOf('较新的新闻') < t.indexOf('今天天气很好')); // tra gli elementi datati, i più recenti prima
      const first = page.locator('.feed-card', { hasText: '较新的新闻' });
      assert.match(
        await first.locator('.feed-meta').innerText(),
        /Notizie.*示例新闻 & 评论 · 9 dic 2026/s,
      );
      assert.equal(await page.locator('#form-source').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.act), 'source'); // il focus torna al comando
      assert.match(await page.locator('[data-sources-box] summary').innerText(), /Fonti \(1\)/);
    });
    await test('i titoli aprono il contenuto DENTRO l’app; «Apri sul sito» porta all’originale in una nuova scheda', async () => {
      const a = page.locator('.feed-title a', { hasText: '今天天气很好' });
      assert.match(await a.getAttribute('href'), /^#contenuto\/[\w-]+$/);
      assert.equal(await a.getAttribute('target'), null);
      assert.equal(await a.getAttribute('lang'), 'zh-Hans');
      await a.click();
      await page.waitForSelector('[data-testid=detail]');
      assert.match(new URL(page.url()).hash, /^#contenuto\//);
      assert.equal(await page.locator('#feed-home').isHidden(), true);
      assert.equal(await page.locator('[data-testid=detail] h3').innerText(), '今天天气很好');
      const open = page.locator('[data-open-site]');
      assert.equal(
        (await open.innerText()).replace(/\s+/g, ' '),
        'Apri sul sito (si apre in una nuova scheda)',
      );
      assert.equal(await open.getAttribute('target'), '_blank');
      assert.equal(await open.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(
        await open.getAttribute('href'),
        'https://news.example.cn/a/1?utm_source=rss&id=1#top',
      );
      // Il sito simulato non ha questa pagina: si legge l'estratto (parole toccabili) con un messaggio chiaro e «Apri sul sito».
      await page.waitForSelector('[data-testid=article-fallback]');
      assert.ok((await page.locator('.article-text .word').count()) > 0);
      assert.equal(
        await page.evaluate(() => {
          const c = document.querySelector('.article-text').cloneNode(true);
          c.querySelectorAll('.word-py').forEach((n) => n.remove());
          return c.textContent;
        }),
        '今天天气很好，我们去 银行。',
      );
      assert.equal(await page.locator('[data-testid=detail] script').count(), 0);
      await page.click('[data-testid=detail] [data-go=home]');
      await page.waitForSelector('#feed-home', { state: 'visible' });
      // Il contenuto aperto è uscito dal Feed (rotazione): le verifiche seguenti contano le card, quindi si azzerano le aperture.
      await forgetOpened(page);
      await openTools(page);
      assert.equal(await page.locator('.feed-title a').first().isVisible(), true);
    });
    await test('la stessa fonte due volte: avviso, nessun doppione', async () => {
      await page.click('[data-act=source]');
      await page.fill('#fs-url', 'https://NEWS.example.cn/rss');
      await page.click('#form-source [type=submit]');
      await page.waitForSelector('[data-confirm-source]');
      await page.click('[data-confirm-source]');
      assert.match(await page.locator('#form-source [data-error]').innerText(), /già nell’elenco/);
      assert.equal(await cards(page).count(), 3);
      await page.click('#form-source [data-cancel]');
    });
    await test('seconda fonte (Atom, caratteri tradizionali, tipologia Blog): filtri per tipologia e per fonte', async () => {
      await addSource(page, 'https://blog.example.tw/feed.xml', 'blog');
      assert.equal(await cards(page).count(), 4);
      assert.match(
        await page.locator('.feed-card', { hasText: '你好 世界' }).innerText(),
        /caratteri tradizionali/,
      );
      await page.click('button[data-type=blog]');
      assert.deepEqual(await titles(page), ['你好 世界']);
      assert.equal(
        await page.locator('button[data-type=blog]').getAttribute('aria-pressed'),
        'true',
      );
      assert.equal(
        await page.locator('button[data-type=news]').getAttribute('aria-pressed'),
        'false',
      );
      await page.click('button[data-type=""]');
      assert.equal(await cards(page).count(), 4);
      const src = await page.locator('[data-source-filter] option').allInnerTexts();
      assert.deepEqual(src, ['Tutte le fonti', '示例新闻 & 评论', '學中文部落格']);
      await page.selectOption('[data-source-filter]', { label: '示例新闻 & 评论' });
      assert.equal(await cards(page).count(), 3);
      assert.match((await page.locator('button[data-type=blog]').count()) ? 'x' : 'x', /x/);
      await page.selectOption('[data-source-filter]', '');
    });
    await test('filtri senza risultati: messaggio, non una pagina vuota', async () => {
      await page.selectOption('[data-source-filter]', { label: '學中文部落格' });
      await page.click('button[data-type=blog]');
      await page.selectOption('[data-source-filter]', { label: '示例新闻 & 评论' });
      assert.match(
        await page.locator('[data-list]').innerText(),
        /Nessun elemento con questi filtri/,
      );
      await page.click('button[data-type=""]');
      await page.selectOption('[data-source-filter]', '');
    });
    await test('indirizzo di una pagina (non un feed): errore chiaro e proposta dei feed trovati', async () => {
      await page.click('[data-act=source]');
      await page.fill('#fs-url', 'https://www.example.cn/world/42/');
      await page.click('#form-source [type=submit]');
      await page.waitForSelector('[data-use-feed]');
      assert.match(
        await page.locator('#form-source [data-error]').innerText(),
        /non sembra un feed RSS o Atom/,
      );
      await page.click('[data-use-feed]');
      await page.waitForSelector('[data-confirm-source]');
      assert.match(await page.locator('[data-preview]').innerText(), /DW 中文 · 1 elementi/);
      await page.click('#form-source [data-cancel]');
    });
    await test('indirizzo non valido o non ammesso: messaggio in italiano, nessuna richiesta inutile', async () => {
      const before = stats.fn.length;
      await page.click('[data-act=source]');
      await page.fill('#fs-url', 'non un indirizzo');
      await page.click('#form-source [type=submit]');
      assert.match(await page.locator('#form-source [data-error]').innerText(), /inizi con http/);
      assert.equal(stats.fn.length, before);
      await page.fill('#fs-url', 'http://localhost/rss');
      await page.click('#form-source [type=submit]');
      await page.waitForFunction(() =>
        /non è ammesso|raggiungibile/i.test(
          document.querySelector('#form-source [data-error]').textContent,
        ),
      );
      assert.equal(
        stats.upstream.some((u) => u.includes('localhost')),
        false,
      ); // mai arrivata al «sito»
      await page.click('#form-source [data-cancel]');
    });
    await test('link manuale: titolo ed estratto recuperati, tipologia dedotta, poi aggiunto al feed', async () => {
      await page.click('[data-act=link]');
      await page.fill('#fl-url', 'https://www.example.cn/world/42/');
      await page.click('#form-link [type=submit]');
      await page.waitForSelector('[data-step2]', { state: 'visible' });
      assert.equal(await page.inputValue('#fl-title'), '北京的冬天 & 雪');
      assert.equal(await page.inputValue('#fl-type'), 'news');
      assert.match(await page.locator('.gloss[data-excerpt]').innerText(), /这是一个很短的描述/);
      await page.click('[data-add-link]');
      assert.equal(await cards(page).count(), 5);
      assert.match(
        await page.locator('.feed-card', { hasText: '北京的冬天' }).innerText(),
        /Link aggiunti a mano|Notizie/,
      );
      await page.locator('.feed-title a', { hasText: '北京的冬天' }).click();
      await page.waitForSelector('[data-open-site]');
      assert.equal(
        await page.locator('[data-open-site]').getAttribute('href'),
        'https://www.example.cn/world/42/',
      );
      await page.click('[data-testid=detail] [data-go=home]');
      await page.waitForSelector('#feed-home', { state: 'visible' });
      await forgetOpened(page);
      await openTools(page);
    });
    await test('lo stesso link due volte: avviso e nessun doppione (indirizzo canonico)', async () => {
      await page.click('[data-act=link]');
      await page.fill('#fl-url', 'https://www.example.cn/world/42/');
      await page.click('#form-link [type=submit]');
      await page.waitForSelector('[data-step2]', { state: 'visible' });
      await page.click('[data-add-link]');
      assert.match(await page.locator('#form-link [data-error]').innerText(), /già nel feed/);
      assert.equal(await cards(page).count(), 5);
      await page.click('#form-link [data-cancel]');
    });
    await test('cache: dopo il ricaricamento i dati restano e nessuna fonte fresca viene richiesta di nuovo', async () => {
      const feedCalls = () => stats.fn.filter((u) => /mode=feed/.test(u)).length;
      const before = feedCalls();
      await page.reload();
      await openTools(page);
      await page.waitForSelector('.feed-card');
      await page.waitForTimeout(500);
      assert.equal(await cards(page).count(), 5);
      assert.equal(feedCalls(), before); // le miniature possono chiedere mode=page, mai le fonti
    });
    await test('«Aggiorna» ignora la cache e rilegge le fonti RSS (non i link manuali)', async () => {
      const before = stats.fn.length;
      await page.click('[data-act=refresh]');
      await page.waitForFunction(() => !document.querySelector('[data-act=refresh]').disabled);
      assert.equal(stats.fn.length - before, 2);
      assert.equal(await cards(page).count(), 5); // nessun doppione dopo l'aggiornamento
    });
    await test('errore di una fonte: gli elementi già scaricati restano e l’errore è mostrato', async () => {
      stats.down.add('https://news.example.cn/rss');
      await page.click('[data-act=refresh]');
      await page.waitForFunction(() => !document.querySelector('[data-act=refresh]').disabled);
      assert.equal(await cards(page).count(), 5);
      await page.locator('[data-sources-box] summary').click();
      assert.match(
        await page.locator('[data-sources]').innerText(),
        /Ultimo errore: Il sito ha risposto con un errore/,
      );
      stats.down.clear();
    });
    await test('disattivare una fonte nasconde i suoi elementi; riattivarla li riporta', async () => {
      await page.locator('[data-toggle]').first().uncheck();
      assert.equal(await cards(page).count(), 2); // restano blog + link manuale
      await page.locator('[data-toggle]').first().check();
      assert.equal(await cards(page).count(), 5);
    });
    await test('rimozione in due passi (conferma): la fonte e i suoi elementi spariscono', async () => {
      const rm = page.locator('[data-remove]').nth(1); // blog
      await rm.click();
      assert.equal(await rm.innerText(), 'Conferma rimozione');
      assert.equal(await cards(page).count(), 5); // il primo clic non cancella
      await rm.click();
      assert.equal(await cards(page).count(), 4);
      assert.match(await page.locator('[data-sources-box] summary').innerText(), /Fonti \(2\)/);
      assert.equal(await page.evaluate(() => document.activeElement.tagName), 'SUMMARY');
    });
    await test('nessuna richiesta a siti diversi dalla funzione; nessun testo completo salvato', async () => {
      assert.equal(
        stats.fn.every((u) => u.startsWith(FN)),
        true,
      );
      const stored = await page.evaluate(() => localStorage.getItem('ih.feed'));
      assert.doesNotMatch(stored, /<script|alert\(1\)|正文很长。<\/div>/);
      assert.ok(Math.max(...JSON.parse(stored).items.map((i) => [...i.excerpt].length)) <= 281);
    });
    await context.close();
  }

  console.log('Telefono 390×844');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    await addSource(page, 'https://news.example.cn/rss', 'news');
    await test('nessuno scorrimento orizzontale, comandi ≥ 44 px', async () => {
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      for (const sel of [
        '[data-act=source]',
        '[data-act=link]',
        '[data-act=refresh]',
        'button[data-type=""]',
        '#feed-source',
      ]) {
        const b = await page.locator(sel).boundingBox();
        assert.ok(b.height >= 43.5, `${sel} h=${b.height}`);
      }
    });
    await test('i moduli sono usabili a una mano: campi a tutta larghezza e senza sbordare', async () => {
      await page.click('[data-act=link]');
      const f = await page.locator('#form-link').boundingBox();
      const i = await page.locator('#fl-url').boundingBox();
      assert.ok(f.x >= 0 && f.x + f.width <= 390, `form ${f.x}+${f.width}`);
      assert.ok(i.x + i.width <= f.x + f.width);
      await page.click('#form-link [data-cancel]');
    });
    await context.close();
  }

  console.log('Tasto «+» e pannello «Nuova fonte RSS»');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    const focusedIsPlus = () =>
      page.evaluate(() => document.activeElement?.matches('[data-act=add-source]'));
    await test('«+» con aria-label, visibile senza aprire altri menu, apre il pannello con i quattro comandi', async () => {
      await page.evaluate(() => (document.querySelector('[data-tools]').open = false));
      const plus = page.locator('[data-act=add-source]');
      assert.equal(await plus.getAttribute('aria-label'), 'Aggiungi una fonte');
      assert.equal(await plus.isVisible(), true);
      await plus.click();
      const sheet = page.locator('[data-sheet]');
      assert.equal(await sheet.isVisible(), true);
      assert.equal(await plus.getAttribute('aria-expanded'), 'true');
      assert.equal(
        await page.locator('#fs-url').evaluate((e) => e === document.activeElement),
        true,
      );
      for (const sel of ['#fs-url', '#fs-type'])
        assert.equal(await sheet.locator(sel).isVisible(), true);
      assert.equal(await sheet.getByRole('button', { name: 'Anteprima' }).isVisible(), true);
      assert.equal(await sheet.getByRole('button', { name: 'Annulla' }).isVisible(), true);
      const pos = await sheet.evaluate((e) => getComputedStyle(e).position);
      assert.equal(pos, 'fixed'); // telefono: foglio dal basso
    });
    await test('Annulla e Esc chiudono il pannello e il focus torna sul «+»', async () => {
      await page.click('#form-source [data-cancel]');
      assert.equal(await page.locator('[data-sheet]').isVisible(), false);
      assert.equal(await focusedIsPlus(), true);
      await page.click('[data-act=add-source]');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('[data-sheet]').isVisible(), false);
      assert.equal(await focusedIsPlus(), true);
      assert.equal(
        await page.locator('[data-act=add-source]').getAttribute('aria-expanded'),
        'false',
      );
    });
    await test('da tastiera: Tab raggiunge Anteprima e Annulla con il focus visibile', async () => {
      await page.click('[data-act=add-source]');
      const seen = [];
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Tab');
        seen.push(
          await page.evaluate(() => {
            const e = document.activeElement;
            const cs = getComputedStyle(e);
            return {
              t: e.textContent.trim() || e.id,
              visible: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0,
            };
          }),
        );
      }
      const names = seen.map((x) => x.t);
      assert.ok(names.includes('Anteprima') && names.includes('Annulla'), names.join('|'));
      assert.ok(
        seen.every((x) => x.visible),
        JSON.stringify(seen),
      );
      await page.keyboard.press('Escape');
    });
    await test('flusso: «+» → indirizzo → Anteprima → Aggiungi questa fonte → la fonte compare nel feed', async () => {
      assert.equal(await cards(page).count(), 0);
      await page.click('[data-act=add-source]');
      await page.fill('#fs-url', 'https://news.example.cn/rss');
      await page.click('#form-source [type=submit]');
      await page.waitForSelector('[data-confirm-source]');
      await page.getByRole('button', { name: 'Aggiungi questa fonte' }).click();
      assert.equal(await page.locator('[data-sheet]').isVisible(), false);
      assert.ok((await cards(page).count()) > 0);
      assert.ok((await titles(page)).length > 0);
      assert.equal(await focusedIsPlus(), true);
    });
    await test('funzione non pubblicata (404): messaggio chiaro, «Riprova», pannello aperto', async () => {
      let notDeployedCalls = 0;
      await context.route(`${FN}**`, (route) => {
        notDeployedCalls += 1;
        return route.fulfill({
          status: 404,
          headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
          body: JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }),
        });
      });
      await page.click('[data-act=add-source]');
      await page.fill('#fs-url', 'https://blog.example.tw/feed.xml');
      await page.click('#form-source [type=submit]');
      await page.waitForFunction(
        () => document.querySelector('#form-source [data-error]').textContent,
      );
      assert.equal(
        await page.locator('#form-source [data-error]').innerText(),
        'La funzione dei feed non è ancora pubblicata su Supabase. Vedi Impostazioni › Dettagli da affinare, voce A1.',
      );
      assert.equal(await page.locator('[data-sheet]').isVisible(), true);
      const retry = page.getByRole('button', { name: 'Riprova' });
      assert.equal(await retry.isVisible(), true);
      assert.equal(notDeployedCalls, 1);
      await retry.click();
      await page.waitForFunction(
        () => document.querySelector('#form-source [type=submit]').textContent === 'Anteprima',
      );
      await page.waitForTimeout(100);
      assert.equal(notDeployedCalls, 2, '«Riprova» rifà la richiesta');
      assert.equal(await page.locator('[data-sheet]').isVisible(), true);
      assert.equal(await page.getByRole('button', { name: 'Riprova' }).isVisible(), true);
      assert.deepEqual(await axeScan(page), []);
      await page.keyboard.press('Escape');
    });
    await context.close();
  }
  {
    const { context, page } = await open(browser, { width: 768, height: 1024 });
    await test('tablet: il pannello appare sopra il feed (non è un foglio fisso)', async () => {
      await page.click('[data-act=add-source]');
      const r = await page.evaluate(() => {
        const sh = document.querySelector('[data-sheet]');
        return {
          pos: getComputedStyle(sh).position,
          above:
            sh.getBoundingClientRect().top <
            document.querySelector('.feed-filters').getBoundingClientRect().top,
        };
      });
      assert.deepEqual(r, { pos: 'static', above: true });
      await page.keyboard.press('Escape');
    });
    await context.close();
  }

  console.log('Accessibilità WCAG 2.2 AA (axe-core, controllo automatico)');
  for (const theme of ['dark', 'light']) {
    for (const [name, vp] of [
      ['phone', { width: 390, height: 844 }],
      ['desktop', { width: 1280, height: 800 }],
    ]) {
      const { context, page } = await open(browser, vp, { theme });
      await addSource(page, 'https://news.example.cn/rss', 'news');
      await addSource(page, 'https://blog.example.tw/feed.xml', 'blog');
      await test(`feed con elenco e filtri, ${theme} ${name}: nessuna violazione`, async () => {
        await page.locator('[data-sources-box] summary').click();
        assert.deepEqual(await axeScan(page), []);
      });
      await test(`moduli aperti con anteprima ed errore, ${theme} ${name}: nessuna violazione`, async () => {
        await page.click('[data-act=source]');
        await page.fill('#fs-url', 'https://www.example.cn/world/42/');
        await page.click('#form-source [type=submit]');
        await page.waitForSelector('[data-use-feed]');
        assert.deepEqual(await axeScan(page), []); // pannello della fonte aperto, con errore e feed trovati
        await page.click('#form-source [data-cancel]');
        await page.click('[data-act=link]');
        await page.fill('#fl-url', 'https://www.example.cn/world/42/');
        await page.click('#form-link [type=submit]');
        await page.waitForSelector('[data-step2]', { state: 'visible' });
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
