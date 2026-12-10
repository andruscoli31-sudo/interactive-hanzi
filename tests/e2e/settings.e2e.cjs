/* global axe */
// Test end-to-end della PARTE 8: ogni impostazione cambia davvero il comportamento; backup, esportazione e
// importazione ripristinano i dati. npm run e2e:settings
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const problems = [];
let passed = 0;
const VP = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } };

const FEED = {
  sources: [
    {
      id: 's1',
      kind: 'rss',
      title: 'Notizie di prova',
      url: 'https://ex.cn/rss',
      category: 'news',
      enabled: true,
      last_fetched_at: Date.now(),
    },
    {
      id: 's2',
      kind: 'rss',
      title: 'Blog di prova',
      url: 'https://ex.tw/feed',
      category: 'blog',
      enabled: true,
      last_fetched_at: Date.now(),
    },
  ],
  items: [
    {
      id: 'i1',
      source_id: 's1',
      type: 'news',
      title: '中国历史的一天',
      url: 'https://ex.cn/a',
      canonical_url: 'https://ex.cn/a',
      excerpt: 'x',
      language: 'zh',
      published_at: new Date().toISOString(),
      added_at: Date.now(),
    },
    {
      id: 'i2',
      source_id: 's2',
      type: 'blog',
      title: 'Un post',
      url: 'https://ex.tw/b',
      canonical_url: 'https://ex.tw/b',
      excerpt: 'y',
      language: 'zh',
      published_at: new Date().toISOString(),
      added_at: Date.now(),
    },
  ],
};

async function open(
  browser,
  vp,
  hash = '#impostazioni',
  { theme, feed = true, context: ctx } = {},
) {
  const context = ctx ?? (await browser.newContext({ viewport: VP[vp], acceptDownloads: true }));
  if (!ctx) {
    await serve(context);
    if (feed)
      await context.addInitScript(
        (f) => !localStorage.getItem('ih.feed') && localStorage.setItem('ih.feed', f),
        JSON.stringify(FEED),
      );
  }
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(PAGE + hash);
  if (theme) await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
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
    console.log(`FAIL  ${name}\n      ${e.message.split('\n')[0]}`);
  }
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
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    );
  });
}

const pick = (page, setting, value) =>
  page.click(`[data-setting="${setting}"]${value != null ? `[data-value="${value}"]` : ''}`);
const root = (page, attr) =>
  page.evaluate((a) => document.documentElement.dataset[a] ?? null, attr);
const css = (page, v) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), v);
const stored = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);

(async () => {
  const browser = await chromium.launch();

  console.log('Struttura');
  {
    const { context, page } = await open(browser, 'desktop');
    await test('sette sezioni nell’ordine del brief, titolo «Impostazioni»', async () => {
      assert.equal(await page.locator('#h-feed').innerText(), 'Impostazioni');
      const titles = await page.locator('.set-section > .title').allInnerTexts();
      assert.deepEqual(titles, [
        'Aspetto',
        'Lettura',
        'Contenuti',
        'Fonti',
        'Uso offline',
        'Account e sincronizzazione',
        'Dati',
      ]);
      assert.match(await page.title(), /^Impostazioni/);
    });
    await test('si raggiunge dall’icona in alto e si torna al Feed', async () => {
      await page.getByRole('link', { name: '‹ Torna al Feed' }).click();
      assert.equal(await page.locator('#h-feed').innerText(), 'Feed');
      await page.getByRole('link', { name: 'Impostazioni' }).click();
      assert.match(page.url(), /#impostazioni$/);
      assert.equal(await page.locator('#settings-host').isVisible(), true);
    });
    await context.close();
  }

  console.log('Aspetto');
  {
    const { context, page } = await open(browser, 'phone');
    await test('tema chiaro: cambia davvero i colori e resta dopo il ricaricamento (senza lampo)', async () => {
      const dark = await css(page, '--bg-base');
      await pick(page, 'theme', 'light');
      assert.equal(await root(page, 'theme'), 'light');
      assert.notEqual(await css(page, '--bg-base'), dark);
      assert.equal(
        await page.locator('[data-setting=theme][data-value=light]').getAttribute('aria-pressed'),
        'true',
      );
      await page.reload();
      assert.equal(await root(page, 'theme'), 'light');
    });
    await test('tema «come il dispositivo» segue la preferenza del sistema', async () => {
      await pick(page, 'theme', 'system');
      await page.emulateMedia({ colorScheme: 'light' });
      await page.reload();
      assert.equal(await root(page, 'theme'), 'light');
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.reload();
      assert.equal(await root(page, 'theme'), 'dark');
    });
    await test('colore d’accento: ciano e rosa cambiano i riempimenti', async () => {
      await pick(page, 'accent', 'cyan');
      assert.equal(await css(page, '--color-accent'), '#00d9ff');
      await pick(page, 'accent', 'pink');
      assert.equal(await css(page, '--color-accent'), '#ff5cba');
      await pick(page, 'accent', 'lime');
      assert.equal(await css(page, '--color-accent'), '#c6ff00');
    });
    await test('dimensione del testo: scala davvero i caratteri dell’interfaccia', async () => {
      const size = () =>
        page.evaluate(() =>
          parseFloat(getComputedStyle(document.querySelector('.set-section p, .gloss')).fontSize),
        );
      const md = await size();
      await pick(page, 'textSize', 'xl');
      assert.ok((await size()) > md * 1.2, `${md} → ${await size()}`);
      await pick(page, 'textSize', 'sm');
      assert.ok((await size()) < md);
      await pick(page, 'textSize', 'md');
    });
    await test('animazioni disattivate: durate azzerate; riattivate: tornano', async () => {
      const dur = () => css(page, '--motion-view');
      assert.equal(await dur(), '300ms');
      await pick(page, 'motion');
      assert.equal(await root(page, 'motion'), 'off');
      assert.equal(await dur(), '0.01ms');
      await page.reload();
      assert.equal(await dur(), '0.01ms');
      await pick(page, 'motion');
      assert.equal(await dur(), '300ms');
    });
    await context.close();
  }

  console.log('Lettura');
  {
    const { context, page } = await open(browser, 'desktop');
    await test('pinyin predefinito: spento nasconde il pinyin e allinea il pulsante in alto', async () => {
      await pick(page, 'pinyin');
      assert.equal(await root(page, 'pinyin'), 'off');
      assert.equal(await page.locator('#pinyin-toggle').getAttribute('aria-pressed'), 'false');
      await page.reload();
      assert.equal(await root(page, 'pinyin'), 'off');
      await pick(page, 'pinyin');
      assert.equal(await root(page, 'pinyin'), 'on');
    });
    await test('dimensione della trascrizione e velocità valgono nel lettore', async () => {
      await pick(page, 'transcriptSize', 'lg');
      await pick(page, 'rate', '1.5');
      assert.equal((await stored(page, 'ih.reader')).size, 'lg');
      await page.goto(PAGE + '#leggi/demo');
      await page.waitForSelector('.cue');
      assert.equal(await page.locator('.reader').getAttribute('data-reader-size'), 'lg');
      await page.waitForFunction(
        () => document.querySelector('[data-testid=media]').playbackRate === 1.5,
      );
      assert.match(await page.locator('[data-rate-text]').innerText(), /1\.5×/);
    });
    await context.close();
  }

  console.log('Contenuti e fonti');
  {
    const { context, page } = await open(browser, 'desktop');
    await test('disattivare una tipologia la toglie dal feed; non si può disattivare l’ultima', async () => {
      await page.goto(PAGE + '');
      assert.equal(await page.locator('[data-list] .feed-card').count(), 2);
      await page.goto(PAGE + '#impostazioni');
      await pick(page, 'types', 'news');
      await page.getByRole('link', { name: '‹ Torna al Feed' }).click();
      assert.equal(await page.locator('[data-list] .feed-card').count(), 1);
      assert.equal(await page.getByRole('button', { name: /^Notizie/ }).count(), 0);
      await page.getByRole('link', { name: 'Impostazioni' }).click();
      for (const t of ['video', 'music', 'text', 'other']) await pick(page, 'types', t);
      await pick(page, 'types', 'blog');
      assert.match(
        await page.locator('[data-testid=settings-status]').innerText(),
        /almeno una tipologia/,
      );
      assert.equal(
        await page.locator('[data-setting=types][data-value=blog]').getAttribute('aria-pressed'),
        'true',
      );
    });
    await test('interessi: si selezionano e si salvano', async () => {
      await pick(page, 'interests', 'storia');
      await pick(page, 'interests', 'cucina');
      assert.deepEqual((await stored(page, 'ih.settings')).settings.content.interests, [
        'storia',
        'cucina',
      ]);
    });
    await test('«Per te»: compare con il motivo e il punteggio spiegato; il motivo sparisce senza l’interesse', async () => {
      await pick(page, 'types', 'news'); // la tipologia disattivata prima torna visibile
      await page.getByRole('link', { name: '‹ Torna al Feed' }).click();
      const box = page.locator('.feed-foryou');
      assert.equal(await box.isVisible(), true);
      assert.match(await box.innerText(), /parla di «storia», uno dei tuoi interessi \(\+4\)/);
      assert.match(await box.innerText(), /Punteggio 6/); // interesse +4, tipologia scelta +2
      assert.match(await box.innerText(), /tipologia che hai scelto: Notizie \(\+2\)/);
      await box.locator('summary').click();
      assert.match(await box.innerText(), /Nessun modello di apprendimento automatico/);
      assert.deepEqual(await axeScan(page), []);
      await page.getByRole('link', { name: 'Impostazioni' }).click();
      await pick(page, 'interests', 'storia');
      await page.getByRole('link', { name: '‹ Torna al Feed' }).click();
      assert.doesNotMatch(await page.locator('.feed-foryou').innerText(), /storia/);
      await page.getByRole('link', { name: 'Impostazioni' }).click();
      await pick(page, 'interests', 'storia');
    });
    await test('fonti: disattiva (sparisce dal feed), riattiva, rimuovi con conferma', async () => {
      await page.getByRole('button', { name: 'Disattiva la fonte Blog di prova' }).click();
      assert.equal((await stored(page, 'ih.feed')).sources[1].enabled, false);
      await page.getByRole('button', { name: 'Attiva la fonte Blog di prova' }).click();
      await page.getByRole('button', { name: 'Rimuovi la fonte Notizie di prova' }).click();
      assert.equal((await stored(page, 'ih.feed')).sources.length, 2);
      await page.getByRole('button', { name: 'Conferma: rimuovi' }).click();
      assert.equal((await stored(page, 'ih.feed')).sources.length, 1);
    });
    await context.close();
  }

  console.log('Dati: esportazione, importazione, ripristino');
  {
    const { context, page } = await open(browser, 'desktop', '#leggi/demo');
    await page.waitForSelector('.cue');
    await page
      .locator('.cue[data-i="4"] .word', { has: page.getByText('银行', { exact: true }) })
      .first()
      .click();
    await page.waitForSelector('#lex-host .lex-panel');
    await page.click('[data-add-hanzi]');
    await page.click('[data-save-sentence]');
    await page.click('[data-add-draft]');
    await page.goto(PAGE + '#impostazioni');
    await pick(page, 'accent', 'violet');
    await pick(page, 'interests', 'storia');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ih-')), 'backup.json');
    await test('esporta un JSON con salvati, bozze, fonti e impostazioni', async () => {
      const [dl] = await Promise.all([
        page.waitForEvent('download'),
        page.click('[data-key=export]'),
      ]);
      assert.match(dl.suggestedFilename(), /^interactive-hanzi-backup-\d{4}-\d{2}-\d{2}\.json$/);
      await dl.saveAs(file);
      const b = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(b.app, 'interactive-hanzi');
      assert.equal(b.data.library.saves.length, 2);
      assert.equal(b.data.library.drafts.length, 1);
      assert.equal(b.data.feed.sources.length, 2);
      assert.equal(b.data.settings.settings.appearance.accent, 'violet');
      assert.doesNotMatch(JSON.stringify(b), /service_role|password/i);
    });
    await context.close();

    const fresh = await open(browser, 'desktop', '#impostazioni', { feed: false });
    await test('importa su un dispositivo vuoto: tutto ritorna, impostazioni comprese', async () => {
      await fresh.page.setInputFiles('[data-testid=import-input]', file);
      await Promise.all([fresh.page.waitForNavigation(), fresh.page.click('[data-key=import]')]);
      await fresh.page.waitForSelector('[data-testid=settings-status]');
      assert.match(
        await fresh.page.locator('[data-testid=settings-status]').innerText(),
        /Importato: 2 salvati, 1 bozze, 0 cartelle, 2 fonti/,
      );
      assert.equal(await root(fresh.page, 'accent'), 'violet');
      assert.equal((await stored(fresh.page, 'ih.library')).saves.length, 2);
      await fresh.page.getByRole('link', { name: '‹ Torna al Feed' }).click();
      assert.equal(await fresh.page.locator('[data-list] .feed-card').count(), 2);
      await fresh.page.goto(PAGE + '#raccolte');
      await fresh.page.waitForSelector('#library-app .lib-tabs');
      assert.equal(await fresh.page.locator('[data-testid=saved-list] .lib-card').count(), 2);
    });
    await test('un file non valido è respinto con un messaggio e i dati restano', async () => {
      await fresh.page.goto(PAGE + '#impostazioni');
      const bad = path.join(path.dirname(file), 'rotto.json');
      fs.writeFileSync(bad, '{"non":"un backup"}');
      await fresh.page.setInputFiles('[data-testid=import-input]', bad);
      await fresh.page.click('[data-key=import]');
      await fresh.page.waitForFunction(() =>
        /annullata/.test(document.querySelector('[data-testid=settings-status]').textContent),
      );
      assert.match(
        await fresh.page.locator('[data-testid=settings-status]').innerText(),
        /non è un backup/,
      );
      assert.equal((await stored(fresh.page, 'ih.library')).saves.length, 2);
    });
    await test('ripristina i valori predefiniti', async () => {
      await fresh.page
        .getByRole('button', { name: 'Ripristina le impostazioni predefinite' })
        .click();
      assert.equal(await root(fresh.page, 'accent'), 'lime');
    });
    await test('senza accesso all’account lo dichiara: impostazioni solo sul dispositivo', async () => {
      assert.match(
        await fresh.page.locator('[data-testid=sync-note]').innerText(),
        /restano su questo dispositivo/,
      );
    });
    await fresh.context.close();
  }

  console.log('Accessibilità WCAG 2.2 AA (axe-core)');
  for (const theme of ['dark', 'light']) {
    for (const vp of ['phone', 'desktop']) {
      const { context, page } = await open(browser, vp, '#impostazioni', { theme });
      await test(`impostazioni, ${theme} ${vp}: nessuna violazione`, async () => {
        assert.deepEqual(await axeScan(page), []);
      });
      await context.close();
    }
  }
  for (const accent of ['cyan', 'violet', 'pink']) {
    for (const theme of ['dark', 'light']) {
      const { context, page } = await open(browser, 'phone', '#impostazioni', { theme });
      await test(`accento ${accent}, ${theme}: nessuna violazione`, async () => {
        await pick(page, 'accent', accent);
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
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
