/* global axe */
// Test end-to-end dei pin: pressione lunga su una card del Feed → foglio «Salva in una cartella» → «+ Crea cartella» (cartella e pin
// in un passo) → la cartella compare in Raccolte con il pin. Anche: alternativa da tastiera (pulsante, menu contestuale, Esc, focus),
// dedup, più cartelle per contenuto, riordino con i pulsanti, eliminazione che non tocca i contenuti. Dati nel dispositivo, nessuna rete.
// npm run e2e:pins
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const problems = [];
let passed = 0;
const T0 = Date.parse('2026-12-10T09:00:00Z');
const url = (i) => `https://site.example/${i}`;

function dataset() {
  const sources = [
    {
      id: 's1',
      kind: 'rss',
      title: 'BBC 中文',
      url: 'https://x.example/s1',
      category: 'news',
      enabled: true,
      last_fetched_at: Date.now(),
      metadata: {},
      version: 1,
      created_at: 1,
      updated_at: 1,
      deleted_at: null,
    },
  ];
  const items = Array.from({ length: 6 }, (_, i) => ({
    id: `it${i}`,
    source_id: 's1',
    type: ['news', 'video', 'blog'][i % 3],
    title: `第${i}条：新闻很好`,
    url: url(i),
    canonical_url: url(i),
    excerpt: `摘要${i}`,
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

async function open(browser, vp, theme) {
  const context = await browser.newContext({ viewport: vp });
  await serve(context);
  await context.addInitScript(
    ([feed, th]) => {
      if (!localStorage.getItem('ih.feed')) localStorage.setItem('ih.feed', JSON.stringify(feed));
      window.__IH_CONFIG__ = { feedUrl: '', anonKey: '', supabaseUrl: '' };
      if (th)
        document.addEventListener(
          'DOMContentLoaded',
          () => (document.documentElement.dataset.theme = th),
        );
    },
    [dataset(), theme ?? null],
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
  await page.goto(PAGE + '#feed');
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

const card = (page, i) => page.locator(`.feed-card--pin[data-id="it${i}"]`);
const sheet = (page) => page.locator('[data-testid=pin-sheet]');
const lib = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ih.library') ?? '{}'));
const live = (arr) => (arr ?? []).filter((r) => !r.deleted_at);

/** Pressione lunga con il puntatore: giù, attesa oltre i 500 ms, su. */
async function longPress(page, i, { move = 0 } = {}) {
  await card(page, i).scrollIntoViewIfNeeded(); // il mouse deve stare sopra la card, dentro lo schermo
  const box = await card(page, i).locator('.feed-title').boundingBox();
  const x = box.x + 10;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (move) await page.mouse.move(x, y + move, { steps: 4 });
  await page.waitForTimeout(650);
  await page.mouse.up();
}
const tab = (page, name) =>
  page.locator('#library-app .lib-tabs').getByRole('button', { name, exact: true });
const goLibrary = async (page) => {
  await page.goto(PAGE + '#raccolte');
  await page.waitForSelector('#library-app .lib-tabs');
  await tab(page, 'Cartelle').click();
};
const goFeed = async (page) => {
  await page.goto(PAGE + '#feed');
  await page.waitForSelector('.feed-card--pin');
};
const createFolder = async (page, name) => {
  await page.click('[data-pin-new]');
  await page.fill('#pin-name', name);
  await page.click('[data-pin-form] [type=submit]');
};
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
    console.log(`Pressione lunga → cartella → Raccolte: ${name}`);
    const { context, page } = await open(browser, vp);

    await test('un tocco breve apre ancora la card; una pressione lunga apre il foglio SENZA aprirla', async () => {
      await longPress(page, 2);
      await sheet(page).waitFor();
      assert.equal(new URL(page.url()).hash, '#feed', 'la card non deve aprirsi');
      assert.match(await sheet(page).innerText(), /Salva in una cartella/);
      assert.match(await sheet(page).innerText(), /第2条/);
      assert.match(await page.locator('[data-pin-empty]').innerText(), /Non hai ancora cartelle/);
      await page.keyboard.press('Escape');
      await sheet(page).waitFor({ state: 'hidden' });
    });

    await test('se il puntatore si sposta (scorrimento) la pressione lunga non scatta', async () => {
      await longPress(page, 3, { move: 40 });
      assert.equal(await sheet(page).isVisible(), false);
    });

    await test('«+ Crea cartella»: nome → cartella e pin in un solo passo, conferma visibile e focus sul pulsante della card', async () => {
      await longPress(page, 2);
      await sheet(page).waitFor();
      await createFolder(page, ' Viaggi ');
      await sheet(page).waitFor({ state: 'hidden' });
      assert.match(await page.locator('[data-toast-text]').innerText(), /Salvato in «Viaggi»/);
      assert.match(await card(page, 2).innerText(), /In 1 cartella/);
      assert.equal(
        await page.evaluate(() => document.activeElement?.closest('.feed-card--pin')?.dataset.id),
        'it2',
      );
      const l = await lib(page);
      assert.equal(live(l.collections).length, 1);
      assert.equal(l.collection_contents.length, 1);
      assert.equal(live(l.contents).length, 1);
      assert.equal(l.contents[0].url, url(2)); // un collegamento: titolo e indirizzo, nessuna copia del contenuto
    });

    await test('la cartella compare in Raccolte (griglia) con il suo pin', async () => {
      await goLibrary(page);
      const folder = page.locator('[data-testid=folder-list] .pin-folder-open');
      assert.equal(await folder.count(), 1);
      assert.match(await folder.innerText(), /Viaggi[\s\S]*1 pin/);
      assert.equal(await folder.locator('.pin-cover').count(), 1); // copertina (qui segnaposto: niente rete)
      await folder.click();
      assert.equal(await page.locator('[data-testid=folder-items] .lib-card').count(), 1);
      assert.match(await page.locator('[data-testid=folder-items]').innerText(), /第2条/);
    });

    await test('dedup: lo stesso contenuto nella stessa cartella non si aggiunge due volte, e il foglio lo segna «Già qui»', async () => {
      await goFeed(page);
      await longPress(page, 2);
      await sheet(page).waitFor();
      const row = page.locator('.pin-row', { hasText: 'Viaggi' });
      assert.match(await row.innerText(), /1 pin/);
      assert.match(await row.innerText(), /Già qui/);
      assert.equal(await row.getAttribute('aria-disabled'), 'true');
      await row.click({ force: true }); // Playwright non clicca gli aria-disabled: un utente sì
      assert.match(await page.locator('[data-pin-error]').innerText(), /già in «Viaggi»/);
      assert.equal((await lib(page)).collection_contents.length, 1);
      // un'altra card si può aggiungere alla stessa cartella: sono due pin
      await page.keyboard.press('Escape');
      await longPress(page, 4);
      await sheet(page).waitFor();
      await page.locator('.pin-row', { hasText: 'Viaggi' }).click();
      await sheet(page).waitFor({ state: 'hidden' });
      assert.equal((await lib(page)).collection_contents.length, 2);
    });

    await test('nome doppio o vuoto: messaggio chiaro, il foglio resta aperto, nulla cambia', async () => {
      await longPress(page, 0);
      await sheet(page).waitFor();
      await createFolder(page, 'viaggi');
      assert.match(await page.locator('[data-pin-error]').innerText(), /Esiste già/);
      assert.equal(await sheet(page).isVisible(), true);
      await page.fill('#pin-name', '   ');
      await page.click('[data-pin-form] [type=submit]');
      assert.match(await page.locator('[data-pin-error]').innerText(), /Scrivi un nome/);
      const l = await lib(page);
      assert.equal(live(l.collections).length, 1);
      assert.equal(l.collection_contents.length, 2);
      await page.keyboard.press('Escape'); // chiude il modulo
      assert.equal(await sheet(page).isVisible(), true);
      await page.keyboard.press('Escape'); // chiude il foglio
      assert.equal(await sheet(page).isVisible(), false);
    });

    await test('un contenuto può stare in più cartelle (una sola riga in contents)', async () => {
      await longPress(page, 2);
      await sheet(page).waitFor();
      await createFolder(page, 'Cucina');
      await sheet(page).waitFor({ state: 'hidden' });
      assert.match(await card(page, 2).innerText(), /In 2 cartelle/);
      const l = await lib(page);
      assert.equal(live(l.collections).length, 2);
      assert.equal(live(l.contents).length, 2); // it2 e it4
      assert.equal(
        l.collection_contents.filter(
          (r) => r.content_id === l.contents.find((c) => c.url === url(2)).id,
        ).length,
        2,
      );
    });

    await context.close();
  }

  console.log('Alternative da tastiera e da lettore di schermo');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    await test('ogni card ha un pulsante «Salva … in una cartella»: Invio apre il foglio, Esc lo chiude e il focus torna al pulsante', async () => {
      const btn = card(page, 1).locator('[data-pin]');
      assert.match(
        await btn.getAttribute('aria-label'),
        /^Salva «第1条：新闻很好» in una cartella$/,
      );
      assert.equal(await btn.getAttribute('aria-haspopup'), 'dialog');
      await btn.focus();
      await page.keyboard.press('Enter');
      await sheet(page).waitFor();
      assert.equal(await sheet(page).getAttribute('role'), 'dialog');
      assert.equal(await sheet(page).getAttribute('aria-modal'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await sheet(page).isVisible(), false);
      assert.equal(
        await page.evaluate(() => document.activeElement?.dataset.pin !== undefined),
        true,
      );
      assert.equal(
        await page.evaluate(() => document.activeElement.closest('.feed-card--pin').dataset.id),
        'it1',
      );
    });
    await test('menu contestuale (tasto Menu / Maiusc+F10 / tasto destro) sul titolo apre lo stesso foglio', async () => {
      await card(page, 3).locator('.feed-title a').dispatchEvent('contextmenu');
      await sheet(page).waitFor();
      assert.match(await sheet(page).innerText(), /第3条/);
      await page.keyboard.press('Escape');
    });
    await test('il focus resta dentro il foglio (Tab e Maiusc+Tab fanno il giro) e si può creare una cartella solo da tastiera', async () => {
      await card(page, 5).locator('[data-pin]').focus();
      await page.keyboard.press('Enter');
      await sheet(page).waitFor();
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab');
        assert.equal(
          await page.evaluate(() =>
            Boolean(document.activeElement.closest('[data-testid=pin-sheet]')),
          ),
          true,
        );
      }
      await page.keyboard.press('Shift+Tab');
      assert.equal(
        await page.evaluate(() =>
          Boolean(document.activeElement.closest('[data-testid=pin-sheet]')),
        ),
        true,
      );
      await page.locator('[data-pin-new]').focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'pin-name');
      await page.keyboard.type('Da leggere');
      await page.keyboard.press('Enter');
      await sheet(page).waitFor({ state: 'hidden' });
      assert.match(await page.locator('[data-toast-text]').innerText(), /Salvato in «Da leggere»/);
      assert.equal((await lib(page)).collection_contents.length, 1);
    });
    await test('il salvataggio è annunciato ai lettori di schermo (regione di stato)', async () => {
      await page.waitForFunction(() =>
        /Salvato in «Da leggere»/.test(document.querySelector('[data-live]').textContent),
      );
    });
    await context.close();
  }

  console.log('Raccolte: riordino con i pulsanti, rinomina, eliminazione');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    // Preparo: «A» con due pin, «B» con un pin (it0 in entrambe).
    await longPress(page, 0);
    await sheet(page).waitFor();
    await createFolder(page, 'A');
    await sheet(page).waitFor({ state: 'hidden' });
    await longPress(page, 1);
    await sheet(page).waitFor();
    await page.locator('.pin-row', { hasText: 'A' }).click();
    await sheet(page).waitFor({ state: 'hidden' });
    await longPress(page, 0);
    await sheet(page).waitFor();
    await createFolder(page, 'B');
    await sheet(page).waitFor({ state: 'hidden' });
    await goLibrary(page);
    const roots = () => page.locator('[data-testid=folder-list] .pin-folder-name').allInnerTexts();

    await test('griglia: A e B, nell’ordine di creazione, con conteggio dei pin', async () => {
      assert.deepEqual(await roots(), ['A', 'B']);
      assert.match(await page.locator('.pin-folder-open', { hasText: 'A' }).innerText(), /2 pin/);
      assert.match(await page.locator('.pin-folder-open', { hasText: 'B' }).innerText(), /1 pin/);
    });
    await test('«Riordina»: Prima/Dopo spostano le cartelle (con pulsanti, nessun trascinamento) e l’ordine resta', async () => {
      await page.getByRole('button', { name: 'Riordina' }).click();
      assert.equal(
        await page.getByRole('button', { name: 'Sposta la cartella A prima' }).isDisabled(),
        true,
      );
      await page.getByRole('button', { name: 'Sposta la cartella A dopo' }).click();
      assert.deepEqual(await roots(), ['B', 'A']);
      assert.match(await page.locator('.lib-live').innerText(), /«A» spostata dopo/);
      await page.reload();
      await page.waitForSelector('#library-app .lib-tabs');
      await tab(page, 'Cartelle').click();
      assert.deepEqual(await roots(), ['B', 'A']);
      await page.getByRole('button', { name: 'Riordina' }).click();
      await page.getByRole('button', { name: 'Fatto' }).click();
      assert.equal(await page.getByRole('button', { name: /Sposta la cartella/ }).count(), 0);
    });
    await test('dentro la cartella: pin con Su/Giù, «Apri» e rimozione che non elimina il contenuto', async () => {
      await page.locator('.pin-folder-open', { hasText: 'A' }).click();
      const titles = () => page.locator('[data-testid=folder-items] .lib-note').allInnerTexts();
      assert.deepEqual(await titles(), ['第0条：新闻很好', '第1条：新闻很好']);
      await page.getByRole('button', { name: /Sposta 第1条：新闻很好 su/ }).click();
      assert.deepEqual(await titles(), ['第1条：新闻很好', '第0条：新闻很好']);
      assert.equal(await page.getByRole('link', { name: /Apri 第1条/ }).count(), 1);
      const before = live((await lib(page)).contents).length;
      await page.getByRole('button', { name: /Rimuovi 第1条：新闻很好 dalla cartella/ }).click();
      assert.deepEqual(await titles(), ['第0条：新闻很好']);
      assert.equal(live((await lib(page)).contents).length, before, 'il contenuto resta');
    });
    await test('rinomina; elimina la cartella (conferma): i contenuti restano, anche nell’altra cartella', async () => {
      await page.fill('#library-app input[type=text]', 'Archivio');
      await page.getByRole('button', { name: 'Rinomina', exact: true }).click();
      assert.match(await page.locator('[data-testid=folder-title]').innerText(), /Archivio/);
      const before = JSON.stringify(
        live((await lib(page)).contents)
          .map((c) => c.id)
          .sort(),
      );
      await page.getByRole('button', { name: 'Elimina cartella' }).click();
      await page.getByRole('button', { name: /Conferma: elimina la cartella/ }).click();
      assert.deepEqual(await roots(), ['B']);
      const l = await lib(page);
      assert.equal(
        JSON.stringify(
          live(l.contents)
            .map((c) => c.id)
            .sort(),
        ),
        before,
      );
      assert.equal(l.collection_contents.length, 1); // il pin di it0 in «B»
      await goFeed(page);
      assert.match(await card(page, 0).innerText(), /In 1 cartella/);
    });
    await context.close();
  }

  console.log('Accessibilità WCAG 2.2 AA (axe-core)');
  for (const theme of ['dark', 'light']) {
    for (const [name, vp] of [
      ['telefono', { width: 390, height: 844 }],
      ['tablet orizzontale', { width: 1180, height: 820 }],
    ]) {
      const { context, page } = await open(browser, vp, theme);
      await test(`Feed con pulsanti, foglio aperto, modulo e griglia, ${theme} ${name}: nessuna violazione`, async () => {
        await page.waitForFunction(
          () => document.querySelector('.feed-card--pin [data-py]').textContent,
        );
        assert.deepEqual(await axeScan(page), [], 'feed');
        await card(page, 1).locator('[data-pin]').click();
        await sheet(page).waitFor();
        await createFolder(page, 'Prova');
        await sheet(page).waitFor({ state: 'hidden' });
        await card(page, 2).locator('[data-pin]').click();
        await sheet(page).waitFor();
        await page.waitForTimeout(500); // fine dell'animazione di apertura: axe legge i colori definitivi
        assert.deepEqual(await axeScan(page), [], 'foglio con cartelle');
        await page.click('[data-pin-new]');
        assert.deepEqual(await axeScan(page), [], 'foglio con modulo');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await goLibrary(page);
        await page.waitForTimeout(600); // fine del cambio di vista (300 ms): axe legge i colori definitivi
        assert.deepEqual(await axeScan(page), [], 'griglia');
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
