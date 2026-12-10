// E2E della PARTE 11: con un vero service worker (server http locale) l'app si apre e funziona senza rete.
// npm run e2e:offline
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
};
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

(async () => {
  const { buildManifest } = await import('../../scripts/build-precache.mjs');
  const manifest = JSON.stringify(buildManifest());
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/precache-manifest.json')
      return res.writeHead(200, { 'content-type': 'application/json' }).end(manifest);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
      return res.writeHead(404).end('no');
    res
      .writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
      .end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const ORIGIN = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: 'allow',
  });
  await context.addInitScript(
    () => (window.__IH_CONFIG__ = { feedUrl: '', anonKey: '', supabaseUrl: '' }),
  );
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));

  console.log('Uso offline (service worker reale)');
  await page.goto(`${ORIGIN}/index.html#impostazioni`);
  await test('il service worker si installa e prende il controllo dopo un ricaricamento', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller);
  });
  await test('«Prepara per l’uso offline» scarica tutto e lo conferma', async () => {
    await page.waitForSelector('[data-key=offline-prepare]');
    await page.click('[data-key=offline-prepare]');
    await page.waitForFunction(
      () =>
        /Tutto salvato/.test(
          document.querySelector('[data-testid=offline-message]')?.textContent ?? '',
        ),
      null,
      { timeout: 90000 },
    );
    await page.waitForFunction(() =>
      /dizionario e librerie (\d+)\/\1,/.test(
        document.querySelector('[data-testid=offline-status]')?.textContent ?? '',
      ),
    );
    const info = await page.locator('[data-testid=offline-status]').innerText();
    assert.match(info, /caratteri (\d+)\/\1\./);
  });
  await test('senza rete l’app si riapre e mostra «Offline»', async () => {
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector('.app-header');
    await page.waitForFunction(() => !document.querySelector('[data-offline]').hidden);
    assert.equal(await page.locator('[data-offline]').innerText(), 'Offline');
    assert.equal(await page.locator('.app-brand').count(), 1);
  });
  await test('senza rete il lettore e il dizionario funzionano (parola toccata → pannello)', async () => {
    await page.goto(`${ORIGIN}/index.html#leggi/demo`);
    await page.waitForSelector('button.word', { timeout: 60000 });
    await page.locator('button.word').first().click();
    await page.waitForSelector('.lex-panel .hanzi', { timeout: 60000 });
  });
  await test('senza rete la sincronizzazione lo dice, non si blocca', async () => {
    await page.goto(`${ORIGIN}/index.html#impostazioni`);
    await page.waitForSelector('#set-offline');
    assert.match(
      await page.locator('#set-offline').locator('xpath=..').innerText(),
      /Servono la rete/,
    );
  });
  await test('«Svuota la cache» toglie i file salvati', async () => {
    await context.setOffline(false);
    await page.reload();
    await page.waitForSelector('[data-key=offline-clear]');
    await page.click('[data-key=offline-clear]');
    await page.waitForFunction(() =>
      /Cache svuotata/.test(
        document.querySelector('[data-testid=offline-message]')?.textContent ?? '',
      ),
    );
    assert.equal(await page.evaluate(() => caches.match('/src/dict/cedict.tsv')), undefined);
  });
  await browser.close();
  server.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.log(`\n${problems.length} problemi:`);
    for (const p of problems) console.log('- ' + p);
    process.exit(1);
  }
})();
