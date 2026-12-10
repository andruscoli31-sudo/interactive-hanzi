// Test end-to-end del ponte da Hanzi SRS: ?q=<parola> e chiave `hanzi-bridge` aprono l'Approfondimento sulla parola.
// Richiede Playwright con Chromium (npm run e2e:bridge). Serve i file senza avviare server.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const PAGE = `${ORIGIN}/index.html`;
const problems = [];
let passed = 0;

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

async function open(browser, viewport, { query = '', key = null, scheme = 'dark' } = {}) {
  const context = await browser.newContext({ viewport });
  await serve(context);
  // Il tema è un'impostazione dell'app (scuro di default), non quello del sistema.
  await context.addInitScript((theme) => {
    localStorage.setItem(
      'ih.settings',
      JSON.stringify({ settings: { appearance: { theme } }, updated_at: 0 }),
    );
  }, scheme);
  if (key) {
    await context.addInitScript((k) => {
      if (!sessionStorage.getItem('bridge-set')) {
        sessionStorage.setItem('bridge-set', '1');
        localStorage.setItem('hanzi-bridge', JSON.stringify({ ...k, ts: Date.now() }));
      }
    }, key);
  }
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`HTTP ${r.status()} ${r.url()}`));
  await page.goto(PAGE + query);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

(async () => {
  const browser = await chromium.launch();
  for (const [label, viewport] of [
    ['Telefono 390×844', { width: 390, height: 844 }],
    ['Desktop 1280×800', { width: 1280, height: 800 }],
  ]) {
    console.log(label);
    for (const scheme of ['dark', 'light']) {
      const { context, page } = await open(browser, viewport, {
        query: `?q=${encodeURIComponent('银行')}`,
        scheme,
      });
      await test(`?q=银行 (${scheme}): Approfondimento in primo piano con pinyin e significato`, async () => {
        await page.waitForSelector('[data-bridge="银行"] .bridge-defs li');
        assert.equal(await page.locator('[data-panel="approfondimento"]').isVisible(), true);
        assert.equal(await page.locator('[data-bridge] .hanzi').textContent(), '银行');
        assert.match(await page.locator('[data-bridge] .pinyin').first().textContent(), /yínháng/);
        assert.equal(
          await page.locator('[data-bridge] .bridge-defs li').first().textContent(),
          'bank',
        );
        assert.equal(await page.evaluate(() => location.search), '');
        assert.equal(await page.evaluate(() => location.hash), '#approfondimento');
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
      });
      const tag = `${viewport.width}-${scheme === 'dark' ? 'scuro' : 'chiaro'}`;
      await page.screenshot({
        path: `/tmp/claude-0/s/211245836485/scratchpad/ih-ponte-${tag}.png`,
      });
      await context.close();
    }
  }

  console.log('Chiave senza ?q=');
  {
    const { context, page } = await open(
      browser,
      { width: 390, height: 844 },
      {
        key: { v: 1, focus: '猫' },
      },
    );
    await test('la chiave recente mette la parola in primo piano e viene tolta', async () => {
      await page.waitForSelector('[data-bridge="猫"]');
      assert.equal(await page.evaluate(() => localStorage.getItem('hanzi-bridge')), null);
    });
    await test('ricaricando, la parola non viene riproposta', async () => {
      await page.reload();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('[data-bridge]').count(), 0);
    });
    await context.close();
  }

  console.log('Indirizzo non valido');
  {
    const { context, page } = await open(
      browser,
      { width: 390, height: 844 },
      {
        query: `?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}`,
      },
    );
    await test('testo non cinese in ?q=: nessuna scheda, si apre il Feed', async () => {
      assert.equal(await page.locator('[data-bridge]').count(), 0);
      assert.equal(await page.locator('[data-panel="feed"]').isVisible(), true);
    });
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} ok, ${problems.length} problemi`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(problems.length ? 1 : 0);
})();
