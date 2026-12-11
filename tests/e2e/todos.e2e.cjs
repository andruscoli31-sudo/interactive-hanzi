/* global axe */
// Test end-to-end di «Dettagli da affinare» (Impostazioni) a 390×844: lista, date, Dettagli, Copia comando, eliminazione con conferma. npm run e2e:todos
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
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
    console.log(`FAIL  ${name}\n      ${e.message.split('\n').slice(0, 6).join('\n      ')}`);
  }
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await serve(context);
  // L'indirizzo di prova non è un contesto sicuro: gli appunti si simulano per verificare cosa viene copiato.
  await context.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t) => (window.__clip = t) },
      configurable: true,
    }),
  );
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(`${PAGE}#impostazioni`);
  await page.waitForSelector('[data-testid=todo-list]');
  const titles = () => page.locator('[data-todo] strong').allInnerTexts();

  await test('sezione separata con le voci iniziali, dalla più recente, ciascuna con la data di creazione', async () => {
    assert.equal(await page.getByRole('heading', { name: 'Dettagli da affinare' }).count(), 1);
    const t = await titles();
    assert.equal(t.length, 8);
    assert.match(t[0], /Ripubblicare la funzione feed/);
    const dates = await page.locator('[data-testid=todo-date]').allInnerTexts();
    assert.match(dates[0], /Creata il 11\/12\/2026/);
    assert.match(dates.at(-1), /Creata il 09\/12\/2026/);
    assert.equal(await page.locator('[data-testid=todo-body]:visible').count(), 0);
  });

  await test('«Dettagli» apre e chiude la descrizione, con i passi in ordine e i comandi in un blocco', async () => {
    const btn = page.locator('[data-todo-toggle]').first();
    assert.equal(await btn.getAttribute('aria-expanded'), 'false');
    await btn.click();
    assert.equal(
      await page.locator('[data-todo-toggle]').first().getAttribute('aria-expanded'),
      'true',
    );
    const body = page.locator('[data-testid=todo-body]:visible').first();
    const steps = await body.locator('ol > li').count();
    assert.ok(steps >= 7);
    assert.equal(await body.locator('pre code').first().innerText(), 'git pull origin main');
    assert.match(await body.innerText(), /mai sb_secret_ o service_role/);
    await page.locator('[data-todo-toggle]').first().click();
    assert.equal(await page.locator('[data-testid=todo-body]:visible').count(), 0);
  });

  await test('«Copia comando» mette il comando negli appunti', async () => {
    await page.locator('[data-todo-toggle]').first().click();
    await page.locator('[data-todo-copy]').nth(1).click();
    const clip = await page.evaluate(() => window.__clip);
    assert.equal(clip, 'npx supabase login');
    await page.locator('[data-todo-toggle]').first().click();
  });

  await test('cestino: chiede conferma; «Annulla» non elimina, la conferma sì (anche dopo il ricaricamento)', async () => {
    const before = (await titles()).length;
    await page.locator('[data-todo-delete]').nth(1).click();
    assert.match(await page.locator('.todo-confirm').innerText(), /Eliminare .*completata/);
    await page.getByRole('button', { name: 'Annulla' }).last().click();
    assert.equal((await titles()).length, before);
    const gone = (await titles())[1];
    await page.locator('[data-todo-delete]').nth(1).click();
    await page.getByRole('button', { name: /Sì, è completata: elimina/ }).click();
    const after = await titles();
    assert.equal(after.length, before - 1);
    assert.ok(!after.includes(gone));
    await page.reload();
    await page.waitForSelector('[data-testid=todo-list]');
    assert.ok(!(await titles()).includes(gone));
  });

  await test('nessun contatore né notifica; le voci non entrano nel database condiviso', async () => {
    assert.equal(
      await page
        .locator('[data-testid=todo-list]')
        .evaluate((n) => n.closest('section').querySelectorAll('.badge, [data-count]').length),
      0,
    );
    const lib = await page.evaluate(() => localStorage.getItem('ih.library') ?? '');
    assert.ok(!lib.includes('Ripubblicare'));
    assert.ok((await page.evaluate(() => localStorage.getItem('ih.todos'))).includes('seeded'));
  });

  await test('accessibilità: sezione con dettagli aperti e conferma', async () => {
    await page.locator('[data-todo-toggle]').first().click();
    await page.locator('[data-todo-delete]').first().click();
    await page.addScriptTag({ path: AXE });
    const v = await page.evaluate(async () => {
      const r = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      });
      return r.violations.map(
        (x) =>
          `${x.id}: ${x.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(' | ')}`,
      );
    });
    assert.deepEqual(v, []);
  });

  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.error(`\n${problems.length} problemi:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
})();
