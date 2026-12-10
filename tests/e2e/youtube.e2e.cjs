/* global axe */
// E2E della PARTE 12: ricerca YouTube (funzione simulata), apertura nel lettore, sottotitoli portati dall'utente.
// npm run e2e:youtube
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const PAGE = `${ORIGIN}/index.html`;
const FN = 'https://fake.supabase.co/functions/v1/youtube';
const problems = [];
let passed = 0;
const V1 = 'abcdefghijk';
const V2 = 'ABCDEFGHIJK';
const RESULTS = [
  {
    id: V1,
    title: '慢速中文新闻',
    channel: '中文频道',
    published_at: '2026-03-01T10:00:00Z',
    duration_sec: 185,
    live: false,
    excerpt: '今天的新闻',
  },
  {
    id: V2,
    title: '中文直播',
    channel: '直播台',
    published_at: '2026-03-02T10:00:00Z',
    duration_sec: null,
    live: true,
    excerpt: '',
  },
];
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await serve(context);
  const seen = [];
  let mode = 'ok';
  await context.route('https://www.youtube.com/**', (r) => r.abort());
  await context.route(`${FN}**`, async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    seen.push(req.url());
    const json = (status, body) =>
      route.fulfill({
        status,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    if (mode === 'quota') return json(429, { ok: false, error: 'quota', message: 'x' });
    return json(200, { ok: true, query: 'x', results: RESULTS });
  });
  await context.addInitScript(
    () =>
      (window.__IH_CONFIG__ = {
        supabaseUrl: 'https://fake.supabase.co',
        feedUrl: '',
        youtubeUrl: 'https://fake.supabase.co/functions/v1/youtube',
        anonKey: 'pub',
      }),
  );
  const page = await context.newPage();
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !/Failed to load resource|ERR_FAILED|youtube/i.test(m.text()) &&
      problems.push(`console: ${m.text()}`),
  );
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(PAGE + '#feed');

  console.log('Ricerca YouTube');
  await test('la ricerca mostra titolo, canale, data e durata; chiamata con la sola chiave pubblica', async () => {
    await page.click('[data-yt] summary');
    await page.getByLabel('Cosa vuoi guardare?').fill('中文 新闻');
    await page.getByRole('button', { name: 'Cerca', exact: true }).click();
    await page.waitForSelector('[data-yt-list] .feed-card');
    assert.equal(await page.locator('[data-yt-list] .feed-card').count(), 2);
    const t = await page.locator('[data-yt-list] .feed-card').first().innerText();
    assert.match(t, /慢速中文新闻/);
    assert.match(t, /中文频道/);
    assert.match(t, /3:05/);
    assert.match(await page.locator('[data-yt-list] .feed-card').nth(1).innerText(), /in diretta/);
    assert.equal(seen.length, 1);
    assert.match(seen[0], /q=%E4%B8%AD%E6%96%87\+%E6%96%B0%E9%97%BB/);
  });
  await test('«Aggiungi al Feed» crea un elemento Video con «Apri nel lettore»', async () => {
    await page.getByRole('button', { name: /Aggiungi al Feed: 慢速中文新闻/ }).click();
    assert.match(await page.locator('[data-yt-status]').innerText(), /Aggiunto al Feed/);
    assert.equal(await page.locator('[data-list] [data-open-video]').count(), 1);
  });
  await test('«Apri nel lettore»: si apre senza trascrizione e chiede i sottotitoli', async () => {
    await page
      .getByRole('button', { name: /Apri nel lettore: 慢速中文新闻/ })
      .first()
      .click();
    await page.waitForFunction((id) => location.hash === `#leggi/yt-${id}`, V1);
    await page.waitForSelector('[data-testid=subtitles-input]', { state: 'attached' });
    assert.match(await page.locator('.reader').innerText(), /Nessuna frase/);
    assert.match(await page.locator('.reader').innerText(), /慢速中文新闻/);
  });
  await test('con un file SRT la trascrizione compare con le parole cliccabili e resta dopo il ricaricamento', async () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yt-')), 'sub.srt');
    fs.writeFileSync(
      f,
      '1\n00:00:01,000 --> 00:00:03,000\n你好，欢迎收看新闻。\n\n2\n00:00:03,500 --> 00:00:05,000\n谢谢大家。\n',
    );
    await page.setInputFiles('[data-testid=subtitles-input]', f);
    await page.waitForSelector('button.word', { timeout: 60000 });
    assert.ok((await page.locator('li.cue').count()) >= 2);
    await page.reload();
    await page.waitForSelector('button.word', { timeout: 60000 });
    assert.match(await page.locator('.reader').innerText(), /慢速中文新闻/);
  });
  await test('un file senza sottotitoli leggibili è respinto con un messaggio', async () => {
    await page.goto(PAGE + `#leggi/yt-${V2}`);
    await page.waitForSelector('[data-testid=subtitles-input]', { state: 'attached' });
    const bad = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yt-')), 'x.srt');
    fs.writeFileSync(bad, 'non sono sottotitoli');
    await page.setInputFiles('[data-testid=subtitles-input]', bad);
    await page.waitForFunction(() => /SRT o VTT/.test(document.querySelector('.reader').innerText));
    assert.match(await page.locator('.reader .feed-error').innerText(), /non contiene sottotitoli/);
  });
  await test('quota esaurita: messaggio in italiano, nessun risultato', async () => {
    mode = 'quota';
    await page.goto(PAGE + '#feed');
    await page.click('[data-yt] summary');
    await page.getByLabel('Cosa vuoi guardare?').fill('altro');
    await page.getByRole('button', { name: 'Cerca', exact: true }).click();
    await page.waitForFunction(() =>
      /limite giornaliero/.test(document.querySelector('[data-yt-error]').textContent),
    );
    assert.equal(await page.locator('[data-yt-list] .feed-card').count(), 0);
  });
  await test('accessibilità: nessuna violazione con i risultati', async () => {
    mode = 'ok';
    await page.getByRole('button', { name: 'Cerca', exact: true }).click();
    await page.waitForSelector('[data-yt-list] .feed-card');
    await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
    const v = await page.evaluate(async () => {
      const r = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      });
      return r.violations.map((x) => `${x.id}: ${x.nodes[0].target}`);
    });
    assert.deepEqual(v, []);
  });
  await context.setOffline(true);
  await test('offline: la ricerca lo dice senza provare la rete', async () => {
    await page.getByRole('button', { name: 'Cerca', exact: true }).click();
    await page.waitForFunction(() =>
      /offline/i.test(document.querySelector('[data-yt-error]').textContent),
    );
  });

  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.log(`\n${problems.length} problemi:`);
    for (const p of problems) console.log('- ' + p);
    process.exit(1);
  }
})();
