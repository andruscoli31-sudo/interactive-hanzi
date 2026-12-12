/* global axe */
// Test end-to-end della PARTE 7: una parola salvata da un video ritrova il suo contesto, salvataggio di frasi,
// ricerca e filtri, bozze (aggiunta da più punti, modifica, riordino), cartelle (crea, rinomina, sposta). npm run e2e:library
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const problems = [];
let passed = 0;
const VP = {
  phone: { width: 390, height: 844 },
  desktop: { width: 1280, height: 800 },
};

async function open(browser, vp, hash = '', { theme, seed } = {}) {
  const context = await browser.newContext({ viewport: VP[vp] });
  await serve(context);
  if (seed)
    await context.addInitScript(
      (s) =>
        !localStorage.getItem('ih.seeded') &&
        (localStorage.setItem('ih.seeded', '1'),
        Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v))),
      seed,
    );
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

const tab = (page, name) => page.getByRole('button', { name, exact: true }).first();
const lib = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ih.library') || '{}'));

(async () => {
  const browser = await chromium.launch();

  console.log('Dal video al contenitore dei salvati');
  {
    const { context, page } = await open(browser, 'desktop', '#leggi/demo');
    await page.waitForSelector('.cue');
    await page
      .locator('.cue[data-i="4"] .word', { has: page.getByText('银行', { exact: true }) })
      .first()
      .click();
    await page.waitForSelector('#lex-host .lex-panel');
    await test('Aggiungi a Hanzi e Salva la frase dal pannello lessicale', async () => {
      await page.click('[data-add-hanzi]');
      await page.click('[data-save-sentence]');
      assert.match(await page.locator('[data-testid=lex-status]').innerText(), /Frase salvata/);
      assert.equal(await page.locator('[data-save-sentence]').getAttribute('aria-pressed'), 'true');
      await page.click('[data-save-sentence]');
      assert.match(await page.locator('[data-testid=lex-status]').innerText(), /già salvata/);
      const l = await lib(page);
      assert.equal(l.saves.filter((s) => s.kind === 'sentence').length, 1);
      assert.equal(l.saves.filter((s) => s.kind === 'word').length, 1);
    });
    await test('Aggiungi alle bozze dal lettore (nessun salvataggio) e senza duplicati', async () => {
      await page.click('[data-add-draft]');
      assert.match(
        await page.locator('[data-testid=lex-status]').innerText(),
        /Aggiunto alle bozze/,
      );
      await page.click('[data-add-draft]');
      assert.match(await page.locator('[data-testid=lex-status]').innerText(), /Già nelle bozze/);
      const l = await lib(page);
      assert.equal(l.drafts.length, 1);
      assert.equal(l.saves.length, 2);
    });
    await context.close();
  }

  console.log('Contenitore: contesto e riapertura');
  const seed = await (async () => {
    // Dati di partenza costruiti nel browser con il codice reale dell'app.
    const { context, page } = await open(browser, 'desktop', '#leggi/demo');
    await page.waitForSelector('.cue');
    for (const [cue, word] of [
      [4, '银行'],
      [0, '我'],
    ]) {
      // Da 1100 px il pannello della parola copre la colonna della trascrizione: lo si chiude prima di toccare un'altra parola.
      if ((await page.locator('.app[data-lex=open]').count()) > 0) {
        await page.keyboard.press('Escape');
        await page.waitForSelector('.app[data-lex=closed]');
      }
      await page
        .locator(`.cue[data-i="${cue}"] .word`, { has: page.getByText(word, { exact: true }) })
        .first()
        .click();
      await page.waitForSelector('#lex-host .lex-panel');
      await page.click('[data-add-hanzi]');
    }
    await page.click('[data-save-sentence]');
    const data = await page.evaluate(() => ({ 'ih.library': localStorage.getItem('ih.library') }));
    await context.close();
    return data;
  })();

  for (const vp of ['phone', 'desktop']) {
    const { context, page } = await open(browser, vp, '#raccolte', { seed });
    await page.waitForSelector('#library-app .lib-tabs');
    await test(`${vp}: elenco con frase, fonte, momento e traduzione`, async () => {
      const list = page.locator('[data-testid=saved-list] .lib-card');
      assert.equal(await list.count(), 3);
      const text = await page.locator('[data-testid=saved-list]').innerText();
      assert.match(text, /Lezione di prova/);
      assert.match(text, /\d:\d\d/);
      assert.match(text, /我们去银行|银行/);
    });
    await test(`${vp}: ricerca per testo e filtro per genere`, async () => {
      await page.fill('#library-app input[type=search]', 'yinhang');
      assert.equal(await page.locator('[data-testid=saved-list] .lib-card').count(), 1);
      assert.match(await page.locator('[data-testid=saved-count]').innerText(), /1 risultato/);
      await page.fill('#library-app input[type=search]', '');
      await page.selectOption('#library-app select >> nth=0', 'sentence');
      assert.equal(await page.locator('[data-testid=saved-list] .lib-card').count(), 1);
      await page.click('[data-key=reset]');
      assert.equal(await page.locator('[data-testid=saved-list] .lib-card').count(), 3);
    });
    await test(`${vp}: filtro per data e fonte`, async () => {
      await page.fill('#library-app input[type=date] >> nth=0', '2999-01-01');
      assert.equal(await page.locator('[data-testid=saved-list] .lib-card').count(), 0);
      assert.match(await page.locator('#library-app .empty-state').innerText(), /Nessun risultato/);
      await page.click('[data-key=reset]');
      const opts = await page
        .locator('#library-app select >> nth=1')
        .locator('option')
        .allInnerTexts();
      assert.ok(opts.includes('Lezione di prova: presentazioni'), opts.join('|'));
      await page.selectOption('#library-app select >> nth=1', {
        label: 'Lezione di prova: presentazioni',
      });
      assert.equal(await page.locator('[data-testid=saved-list] .lib-card').count(), 3);
      await page.click('[data-key=reset]');
    });
    await test(`${vp}: «Riapri nel contenuto» ritrova il punto del video`, async () => {
      const row = page.locator('[data-testid=saved-list] .lib-card', { hasText: '银行' }).first();
      await row.getByRole('link', { name: /Riapri/ }).click();
      await page.waitForSelector('.cue');
      assert.match(page.url(), /#leggi\/demo@\d+$/);
      await page.waitForFunction(
        () => document.querySelector('[data-testid=media]').currentTime > 5,
      );
      const t = await page.evaluate(
        () => document.querySelector('[data-testid=media]').currentTime,
      );
      assert.ok(t >= 10, `posizione ${t}`);
    });
    await context.close();
  }

  console.log('Bozze');
  {
    const { context, page } = await open(browser, 'phone', '#raccolte', { seed });
    await page.waitForSelector('#library-app .lib-tabs');
    await tab(page, 'Bozze').click();
    await test('aggiungere note, modificare e riordinare', async () => {
      for (const t of ['prima', 'seconda', 'terza']) {
        await page.fill('#library-app textarea', t);
        await page.click('#library-app form [type=submit]');
      }
      const texts = () => page.locator('[data-testid=draft-list] .lib-note').allInnerTexts();
      assert.deepEqual(await texts(), ['prima', 'seconda', 'terza']);
      await page.getByRole('button', { name: /Sposta «terza» su/ }).click();
      assert.deepEqual(await texts(), ['prima', 'terza', 'seconda']);
      await page.getByRole('button', { name: /Modifica «seconda»/ }).click();
      await page.fill('[data-testid=draft-list] textarea', 'seconda modificata');
      await page.getByRole('button', { name: 'Salva', exact: true }).click();
      assert.deepEqual(await texts(), ['prima', 'terza', 'seconda modificata']);
      // il focus resta sul comando che si è usato
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Modifica');
    });
    await test('nota vuota rifiutata con messaggio; eliminazione in due passaggi', async () => {
      await page.fill('#library-app textarea', '   ');
      await page.click('#library-app form [type=submit]');
      assert.match(await page.locator('.lib-live').innerText(), /Scrivi una nota/);
      await page.getByRole('button', { name: /Elimina «prima»/ }).click();
      assert.equal(await page.locator('[data-testid=draft-list] .lib-card').count(), 3);
      await page.getByRole('button', { name: /Conferma: elimina/ }).click();
      assert.equal(await page.locator('[data-testid=draft-list] .lib-card').count(), 2);
    });
    await test('le bozze restano dopo il ricaricamento', async () => {
      await page.reload();
      await page.waitForSelector('#library-app .lib-tabs');
      await tab(page, 'Bozze').click();
      assert.equal(await page.locator('[data-testid=draft-list] .lib-card').count(), 2);
    });
    await context.close();
  }
  {
    // Bozza da un altro punto dell'app: scheda del feed
    const { context, page } = await open(browser, 'desktop', '');
    await test('«Aggiungi alle bozze» da un elemento del feed', async () => {
      await page.evaluate(() => {
        localStorage.setItem(
          'ih.feed',
          JSON.stringify({
            sources: [
              {
                id: 's1',
                kind: 'rss',
                title: 'Fonte',
                url: 'https://ex.cn/rss',
                category: 'news',
                enabled: true,
                last_fetched_at: Date.now(),
              },
            ],
            items: [
              {
                id: 'i1',
                source_id: 's1',
                type: 'news',
                title: 'Titolo di prova',
                url: 'https://ex.cn/a',
                canonical_url: 'https://ex.cn/a',
                excerpt: 'Estratto',
                language: 'zh',
                published_at: new Date().toISOString(),
                added_at: Date.now(),
              },
            ],
          }),
        );
      });
      await page.reload();
      await page.locator('.feed-title a', { hasText: 'Titolo di prova' }).click();
      await page.getByRole('button', { name: /Aggiungi alle bozze/ }).click();
      const l = await lib(page);
      assert.equal(l.drafts.length, 1);
      assert.match(l.drafts[0].text, /Titolo di prova\nhttps:\/\/ex\.cn\/a/);
    });
    await context.close();
  }

  console.log('Cartelle');
  {
    const { context, page } = await open(browser, 'desktop', '#raccolte', { seed });
    await page.waitForSelector('#library-app .lib-tabs');
    await tab(page, 'Cartelle').click();
    await test('crea cartelle, annidate, con nomi duplicati rifiutati', async () => {
      await page.fill('#library-app input[type=text]', 'Banca');
      await page.click('#library-app form [type=submit]');
      await page.fill('#library-app input[type=text]', 'banca');
      await page.click('#library-app form [type=submit]');
      assert.match(await page.locator('.lib-live').innerText(), /Esiste già/);
      await page.fill('#library-app input[type=text]', 'Viaggi');
      await page.click('#library-app form [type=submit]');
      await page.fill('#library-app input[type=text]', 'Cina');
      await page.selectOption('#library-app form select', { label: 'Viaggi' });
      await page.click('#library-app form [type=submit]');
      // Griglia: solo il livello principale; la sottocartella «Cina» si apre dentro «Viaggi».
      const names = await page
        .locator('[data-testid=folder-list] .pin-folder-name')
        .allInnerTexts();
      assert.deepEqual(names, ['Banca', 'Viaggi']);
      await page.getByRole('button', { name: /^Viaggi/ }).click();
      assert.deepEqual(
        await page.locator('[data-testid=subfolders] .pin-folder-name').allInnerTexts(),
        ['Cina'],
      );
      await page.getByRole('button', { name: /Tutte le cartelle/ }).click();
    });
    await test('aggiungere una parola salvata a una cartella, spostarla e rinominare', async () => {
      await tab(page, 'Salvati').click();
      const row = page.locator('[data-testid=saved-list] .lib-card', { hasText: '银行' }).first();
      await row.locator('select').selectOption({ label: 'Banca' });
      assert.match(await page.locator('.lib-live').innerText(), /Aggiunto a «Banca»/);
      await tab(page, 'Cartelle').click();
      await page.getByRole('button', { name: /^Banca 0 pin · 1 parola/ }).click();
      assert.equal(await page.locator('[data-testid=folder-items] .lib-card').count(), 1);
      await page
        .locator('[data-testid=folder-items] select')
        .selectOption({ label: 'Viaggi › Cina' });
      assert.equal(await page.locator('[data-testid=folder-items] .lib-card').count(), 0);
      await page.fill('#library-app input[type=text]', 'Banche e posta');
      await page.getByRole('button', { name: 'Rinomina', exact: true }).click();
      assert.match(await page.locator('[data-testid=folder-title]').innerText(), /Banche e posta/);
      const l = await lib(page);
      assert.equal(l.collection_lexical_items.length, 1);
    });
    await test('spostare una cartella dentro una sua sottocartella è impossibile', async () => {
      await page.getByRole('button', { name: /Tutte le cartelle/ }).click();
      await page.getByRole('button', { name: /^Viaggi/ }).click();
      const options = await page
        .locator('#library-app select')
        .first()
        .locator('option')
        .allInnerTexts();
      assert.ok(!options.some((o) => o.includes('Cina')), options.join('|'));
    });
    await test('eliminare una cartella: conferma, sottocartelle e salvati restano', async () => {
      await page.getByRole('button', { name: 'Elimina cartella' }).click();
      await page.getByRole('button', { name: /Conferma: elimina la cartella/ }).click();
      const names = await page
        .locator('[data-testid=folder-list] .pin-folder-name')
        .allInnerTexts();
      assert.deepEqual(names.sort(), ['Banche e posta', 'Cina'].sort());
      const l = await lib(page);
      assert.equal(l.saves.length, 3);
    });
    await context.close();
  }

  console.log('Accessibilità WCAG 2.2 AA (axe-core)');
  for (const theme of ['dark', 'light']) {
    for (const vp of ['phone', 'desktop']) {
      const { context, page } = await open(browser, vp, '#raccolte', { theme, seed });
      await page.waitForSelector('#library-app .lib-tabs');
      for (const name of ['Salvati', 'Bozze', 'Cartelle']) {
        await test(`${name}, ${theme} ${vp}: nessuna violazione`, async () => {
          await tab(page, name).click();
          if (name === 'Bozze') {
            await page.fill('#library-app textarea', 'nota di prova');
            await page.click('#library-app form [type=submit]');
          }
          if (name === 'Cartelle') {
            await page.fill('#library-app input[type=text]', 'Prova');
            await page.click('#library-app form [type=submit]');
          }
          assert.deepEqual(await axeScan(page), []);
        });
      }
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
