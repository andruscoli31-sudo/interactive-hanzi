// Test end-to-end della PARTE 3: navigazione su telefono, tablet e desktop + stato del pinyin.
// Richiede Playwright con Chromium (npm run e2e). Serve i file senza avviare server.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const PAGE = `${ORIGIN}/index.html`;
const problems = [];
let passed = 0;

async function open(browser, viewport, { hash = '', reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion });
  await serve(context);
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`HTTP ${r.status()} ${r.url()}`));
  await page.goto(PAGE + hash);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

const vis = (page, sel) => page.locator(sel).isVisible();
const panel = (a) => `[data-panel="${a}"]`;
const nav = (a) => `[data-nav="${a}"]`;
const activeId = (page) =>
  page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset?.nav || '');
const noOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const settle = (page) => page.waitForTimeout(500); // fine transizione pannelli laterali (400 ms)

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

(async () => {
  const browser = await chromium.launch();

  console.log('Telefono 390×844');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    await test('si apre sul Feed: una sola schermata visibile', async () => {
      assert.equal(await vis(page, panel('feed')), true);
      assert.equal(await vis(page, panel('raccolte')), false);
      assert.equal(await vis(page, panel('approfondimento')), false);
      assert.equal(await page.title(), 'Feed · Interactive Hanzi');
      assert.equal(await page.locator(nav('feed')).getAttribute('aria-current'), 'page');
    });
    await test('la barra in basso è ancorata al fondo e ha tre voci da ≥ 44 px', async () => {
      const box = await page.locator('.app-nav').boundingBox();
      assert.equal(Math.round(box.y + box.height), 844);
      for (const a of ['raccolte', 'feed', 'approfondimento']) {
        const b = await page.locator(nav(a)).boundingBox();
        assert.ok(b.height >= 44 && b.width >= 44, `${a}: ${b.width}×${b.height}`);
      }
    });
    await test('Raccolte: schermata, hash, voce corrente, titolo e focus sul titolo', async () => {
      await page.click(nav('raccolte'));
      assert.equal(await vis(page, panel('raccolte')), true);
      assert.equal(await vis(page, panel('feed')), false);
      assert.equal(new URL(page.url()).hash, '#raccolte');
      assert.equal(await page.locator(nav('raccolte')).getAttribute('aria-current'), 'page');
      assert.equal(await page.locator(nav('feed')).getAttribute('aria-current'), null);
      assert.equal(await page.title(), 'Raccolte · Interactive Hanzi');
      assert.equal(await activeId(page), 'h-raccolte');
      assert.ok(await page.getByText('Ancora nulla di salvato').isVisible());
    });
    await test('Approfondimento: messaggio vuoto in italiano e il tasto Indietro torna a Raccolte', async () => {
      await page.click(nav('approfondimento'));
      assert.ok(await page.getByText('Nessuna parola selezionata').isVisible());
      await page.goBack();
      await page.waitForFunction(() => document.title.startsWith('Raccolte'));
      assert.equal(await vis(page, panel('raccolte')), true);
      assert.equal(await page.title(), 'Raccolte · Interactive Hanzi');
    });
    await test('il pulsante pinyin è sempre visibile, in ogni schermata, nello stesso punto', async () => {
      const positions = [];
      for (const a of ['feed', 'raccolte', 'approfondimento']) {
        await page.click(nav(a));
        assert.equal(await vis(page, '#pinyin-toggle'), true);
        const b = await page.locator('#pinyin-toggle').boundingBox();
        assert.ok(b.height >= 44, `altezza ${b.height}`);
        positions.push(`${Math.round(b.x)},${Math.round(b.y)}`);
      }
      assert.equal(new Set(positions).size, 1, positions.join(' | '));
    });
    await test('pinyin: nasconde/mostra e lo stato resta dopo il ricaricamento', async () => {
      await page.click(nav('approfondimento'));
      assert.equal(await vis(page, '.pinyin'), true);
      assert.equal(await page.locator('#pinyin-toggle').getAttribute('aria-pressed'), 'true');
      await page.click('#pinyin-toggle');
      assert.equal(await vis(page, '.pinyin'), false);
      assert.equal(await page.locator('#pinyin-toggle').getAttribute('aria-pressed'), 'false');
      assert.equal(await page.evaluate(() => localStorage.getItem('ih.pinyin')), 'off');
      await page.reload();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.pinyin), 'off');
      assert.equal(await vis(page, '.pinyin'), false);
      assert.equal(await page.locator('#pinyin-toggle').getAttribute('aria-pressed'), 'false');
      await page.click('#pinyin-toggle');
      assert.equal(await vis(page, '.pinyin'), true);
      await page.reload();
      assert.equal(await vis(page, '.pinyin'), true);
    });
    await test('il pinyin nascosto non compare nemmeno per un attimo al caricamento', async () => {
      await page.evaluate(() => localStorage.setItem('ih.pinyin', 'off'));
      const p2 = await context.newPage();
      await p2.addInitScript(() => {
        window.__seen = [];
        new MutationObserver(() =>
          window.__seen.push(document.documentElement.dataset.pinyin),
        ).observe(document.documentElement, { attributes: true, attributeFilter: ['data-pinyin'] });
      });
      await p2.goto(PAGE + '#approfondimento');
      assert.equal(await p2.evaluate(() => document.documentElement.dataset.pinyin), 'off');
      assert.ok(!(await p2.evaluate(() => window.__seen)).includes('on'));
      await p2.close();
      await page.evaluate(() => localStorage.removeItem('ih.pinyin'));
    });
    await test('apertura diretta da URL e hash sconosciuto', async () => {
      await page.goto(PAGE + '#approfondimento');
      assert.equal(await vis(page, panel('approfondimento')), true);
      await page.goto(PAGE + '#boh');
      assert.equal(await vis(page, panel('feed')), true);
    });
    await test('nessuno scorrimento orizzontale', async () =>
      assert.equal(await noOverflow(page), true));
    await context.close();
  }

  console.log('Tablet 834×1112');
  {
    const { context, page } = await open(browser, { width: 834, height: 1112 });
    await test('il Feed è la base; i pannelli laterali sono chiusi e fuori dall’ordine di tabulazione', async () => {
      assert.equal(await vis(page, panel('feed')), true);
      assert.equal(await vis(page, panel('raccolte')), false);
      assert.equal(await vis(page, panel('approfondimento')), false);
    });
    await test('Approfondimento si apre da destra sopra il Feed, che resta visibile', async () => {
      await page.click(nav('approfondimento'));
      await settle(page);
      assert.equal(await vis(page, panel('approfondimento')), true);
      assert.equal(await vis(page, panel('feed')), true);
      const b = await page.locator(panel('approfondimento')).boundingBox();
      assert.equal(Math.round(b.x + b.width), 834);
      assert.equal(Math.round(b.width), 360);
      assert.equal(await activeId(page), 'h-approfondimento');
      assert.equal(await page.locator('.scrim').evaluate((e) => getComputedStyle(e).opacity), '1');
    });
    await test('Escape chiude il pannello e riporta il focus alla voce che lo aveva aperto', async () => {
      await page.keyboard.press('Escape');
      await settle(page);
      assert.equal(await vis(page, panel('approfondimento')), false);
      assert.equal(new URL(page.url()).hash, '#feed');
      assert.equal(await activeId(page), 'approfondimento');
      assert.equal(await page.locator(nav('feed')).getAttribute('aria-current'), 'page');
    });
    await test('Raccolte si apre da sinistra; il velo chiude il pannello', async () => {
      await page.click(nav('raccolte'));
      await settle(page);
      const b = await page.locator(panel('raccolte')).boundingBox();
      assert.equal(Math.round(b.x), 0);
      await page.mouse.click(780, 500);
      await settle(page);
      assert.equal(await vis(page, panel('raccolte')), false);
      assert.equal(new URL(page.url()).hash, '#feed');
    });
    await test('il pulsante di chiusura nel pannello funziona', async () => {
      await page.click(nav('approfondimento'));
      await settle(page);
      await page.click('[data-panel="approfondimento"] .panel-close');
      await settle(page);
      assert.equal(await vis(page, panel('approfondimento')), false);
    });
    await test('la barra in basso resta utilizzabile con un pannello aperto', async () => {
      await page.click(nav('raccolte'));
      await settle(page);
      await page.click(nav('approfondimento'));
      await settle(page);
      assert.equal(await vis(page, panel('approfondimento')), true);
      assert.equal(await vis(page, panel('raccolte')), false);
    });
    await test('il pinyin si nasconde anche dentro il pannello laterale', async () => {
      assert.equal(await vis(page, '.pinyin'), true);
      await page.click('#pinyin-toggle');
      assert.equal(await vis(page, '.pinyin'), false);
      await page.click('#pinyin-toggle');
    });
    await test('nessuno scorrimento orizzontale', async () =>
      assert.equal(await noOverflow(page), true));
    await context.close();

    const rm = await open(browser, { width: 834, height: 1112 }, { reducedMotion: 'reduce' });
    await test('movimento ridotto: le transizioni dei pannelli sono azzerate', async () => {
      const dur = await rm.page.locator(panel('approfondimento')).evaluate((e) =>
        getComputedStyle(e)
          .transitionDuration.split(',')
          .map((s) => parseFloat(s)),
      );
      assert.ok(
        dur.every((d) => d <= 0.001),
        dur.join(','),
      );
      await rm.page.click(nav('approfondimento'));
      assert.equal(await vis(rm.page, panel('approfondimento')), true); // subito, senza attendere
    });
    await rm.context.close();
  }

  console.log('Desktop 1280×800');
  {
    const { context, page } = await open(browser, { width: 1280, height: 800 });
    await test('le tre colonne sono affiancate e visibili; niente barra in basso né pulsanti di chiusura', async () => {
      for (const a of ['raccolte', 'feed', 'approfondimento'])
        assert.equal(await vis(page, panel(a)), true, a);
      assert.equal(await vis(page, '.app-nav'), false);
      assert.ok(
        await page
          .locator('.panel-close')
          .evaluateAll((els) => els.every((e) => getComputedStyle(e).display === 'none')),
      );
      const [r, f, i] = await Promise.all(
        ['raccolte', 'feed', 'approfondimento'].map((a) => page.locator(panel(a)).boundingBox()),
      );
      assert.equal(Math.round(r.width), 280);
      assert.equal(Math.round(i.width), 360);
      assert.ok(r.x < f.x && f.x < i.x && Math.abs(r.y - f.y) < 1 && Math.abs(f.y - i.y) < 1);
    });
    await test('il link "Vai al contenuto" è il primo elemento raggiungibile da tastiera', async () => {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.className), 'skip-link');
      assert.equal(await vis(page, '.skip-link'), true);
      await page.keyboard.press('Enter');
      assert.equal(await activeId(page), 'h-feed');
    });
    await test('un hash di area sposta il focus sul titolo di quella colonna', async () => {
      await page.evaluate(() => (location.hash = '#approfondimento'));
      await page.waitForFunction(() => document.activeElement?.id === 'h-approfondimento');
    });
    await test('nessuno scorrimento orizzontale', async () =>
      assert.equal(await noOverflow(page), true));
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.log('\nProblemi:\n- ' + problems.join('\n- '));
    process.exit(1);
  }
})();
