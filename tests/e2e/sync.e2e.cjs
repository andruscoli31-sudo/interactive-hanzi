/* global axe */
// E2E della PARTE 10: accesso, sincronizzazione, importazione da Hanzi SRS e scheda parola.
// Supabase è simulato con context.route (nessuna rete). npm run e2e:sync
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const PAGE = `${ORIGIN}/index.html`;
const SB = 'https://fake.supabase.co';
const problems = [];
let passed = 0;
const USER = '11111111-1111-4111-8111-111111111111';

const HANZI = {
  cards: [{ id: 'c1', zh: '银行', py: 'yín háng', it: 'banca' }],
  dict: [{ id: 'd2', zh: '再见' }],
};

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
  const db = {}; // tabella → righe ricevute
  let badPassword = false;
  let missingTables = false;
  await context.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body) =>
      route.fulfill({
        status,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    if (url.pathname === '/auth/v1/token') {
      if (badPassword) return json(400, { error: 'invalid_grant' });
      return json(200, {
        access_token: 'AT',
        refresh_token: 'RT',
        expires_in: 3600,
        user: { id: USER, email: 'prova@example.com' },
      });
    }
    const table = url.pathname.replace('/rest/v1/', '');
    if (missingTables && table !== 'user_data' && table !== 'user_settings')
      return json(404, {
        code: 'PGRST205',
        message: `Could not find the table 'public.${table}' in the schema cache`,
      });
    if (req.method() === 'GET') {
      if (table === 'user_data') return json(200, [{ payload: HANZI }]);
      return json(200, db[table] ?? []);
    }
    if (req.method() === 'POST') {
      const rows = JSON.parse(req.postData());
      (db[table] ??= []).push(...[].concat(rows));
      return route.fulfill({ status: 201, headers: cors, body: '' });
    }
    return route.fulfill({ status: 204, headers: cors });
  });
  await context.addInitScript((cfg) => (window.__IH_CONFIG__ = cfg), {
    feedUrl: '',
    anonKey: 'pub',
    supabaseUrl: SB,
  });
  const page = await context.newPage();
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !/status of (400|404)/.test(m.text()) &&
      problems.push(`console: ${m.text()}`),
  );
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(PAGE + '#impostazioni');

  console.log('Account e sincronizzazione');
  await test('senza accesso c’è il modulo di accesso', async () => {
    await page.waitForSelector('#set-account');
    assert.equal(await page.getByRole('button', { name: 'Accedi' }).count(), 1);
  });
  await test('password errata: messaggio chiaro, nessun accesso', async () => {
    badPassword = true;
    await page.getByLabel('Email').fill('prova@example.com');
    await page.getByLabel('Password').fill('sbagliata');
    await page.getByRole('button', { name: 'Accedi' }).click();
    await page.waitForFunction(() =>
      /non corrette/.test(document.querySelector('[data-testid=settings-status]').textContent),
    );
    assert.equal(await page.evaluate(() => localStorage.getItem('ih.session')), null);
  });
  await test('accesso riuscito: mostra l’email e non salva la password', async () => {
    badPassword = false;
    await page.getByLabel('Email').fill('prova@example.com');
    await page.getByLabel('Password').fill('segreta123');
    await page.getByRole('button', { name: 'Accedi' }).click();
    await page.waitForSelector('[data-testid=account-email]');
    assert.match(
      await page.locator('[data-testid=account-email]').innerText(),
      /prova@example\.com/,
    );
    const dump = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    assert.ok(!dump.includes('segreta123'));
  });
  await test('database senza tabelle: messaggio chiaro sulle migrazioni, non il 404 grezzo', async () => {
    missingTables = true;
    await page.getByRole('button', { name: 'Sincronizza ora' }).click();
    await page.waitForFunction(() =>
      /non riuscita/.test(document.querySelector('[data-testid=settings-status]').textContent),
    );
    const err = await page.locator('[data-testid=sync-error]').innerText();
    assert.match(err, /applicate le migrazioni/);
    assert.doesNotMatch(err, /404|schema cache/);
    missingTables = false;
  });
  await test('«Importa da Hanzi SRS» porta parole e bozze e le invia al database', async () => {
    await page.getByRole('button', { name: 'Importa da Hanzi SRS' }).click();
    await page.waitForFunction(() =>
      /Importate 1 parole e 1 bozze/.test(
        document.querySelector('[data-testid=settings-status]').textContent,
      ),
    );
    const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('ih.library')));
    assert.equal(lib.lexical_items[0].legacy_card_id, 'c1');
    assert.equal(lib.drafts[0].legacy_id, 'd2');
    await page.getByRole('button', { name: 'Sincronizza ora' }).click();
    await page.waitForFunction(() =>
      /completata/.test(document.querySelector('[data-testid=settings-status]').textContent),
    );
    assert.equal(db.lexical_items.at(-1).legacy_card_id, 'c1');
    assert.equal(db.lexical_items.at(-1).user_id, USER);
    assert.equal(db.drafts.at(-1).legacy_id, 'd2');
    assert.match(
      await page.locator('[data-testid=sync-last]').innerText(),
      /Ultima sincronizzazione: (?!mai)/,
    );
  });
  await test('scheda parola: #parola/<id> mostra lettura, significato e contesti', async () => {
    const id = await page.evaluate(
      () => JSON.parse(localStorage.getItem('ih.library')).lexical_items[0].id,
    );
    await page.goto(PAGE + `#parola/${id}`);
    await page.waitForSelector('.lib-word h2', { timeout: 3000 }).catch(async () => {
      throw new Error(await page.locator('#library-app').innerText());
    });
    assert.equal(await page.locator('.lib-word h2').innerText(), '银行');
    assert.match(await page.locator('.lib-word').innerText(), /banca/);
    assert.match(await page.locator('.lib-word').innerText(), /Presente anche in Hanzi SRS/);
    assert.deepEqual(
      await page.evaluate(async () => {
        await new Promise((r) => setTimeout(r, 50));
        return [
          document.querySelector('#app')?.dataset.area ??
            document.querySelector('[data-area]')?.dataset.area,
        ];
      }),
      ['raccolte'],
    );
  });
  await test('parola inesistente: messaggio chiaro', async () => {
    await page.goto(PAGE + '#parola/00000000-0000-4000-8000-000000000000');
    await page.waitForSelector('.lib-word');
    assert.match(await page.locator('.lib-word').innerText(), /Parola non trovata/);
  });
  await test('Esci: torna il modulo, i dati restano', async () => {
    await page.goto(PAGE + '#impostazioni');
    await page.getByRole('button', { name: 'Esci' }).click();
    await page.waitForSelector('#acc-email');
    assert.equal(await page.evaluate(() => localStorage.getItem('ih.session')), null);
    assert.equal(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('ih.library')).lexical_items.length,
      ),
      1,
    );
  });
  await test('accessibilità: nessuna violazione (impostazioni con account)', async () => {
    await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
    const v = await page.evaluate(async () => {
      const r = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      });
      return r.violations.map((x) => `${x.id}: ${x.nodes[0].target}`);
    });
    assert.deepEqual(v, []);
  });

  console.log('Chiave pubblica e fonti suggerite');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await serve(ctx);
    await ctx.addInitScript(
      () =>
        (window.__IH_CONFIG__ = {
          supabaseUrl: 'https://fake.supabase.co',
          feedUrl: 'https://fake.supabase.co/functions/v1/feed',
        }),
    );
    const p = await ctx.newPage();
    p.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
    await p.goto(PAGE + '#feed');
    await test('senza chiave il Feed lo dice e propone le fonti suggerite', async () => {
      await p.waitForSelector('[data-suggested-list] button');
      assert.match(await p.locator('[data-note]').innerText(), /manca la chiave pubblica/);
      assert.equal(await p.locator('[data-suggested-list] button').count(), 2);
    });
    await test('una chiave segreta è rifiutata, una pubblica è accettata e salvata', async () => {
      await p.goto(PAGE + '#impostazioni');
      await p.getByLabel('Chiave pubblica del progetto').fill('sb_secret_AbCdEfGhIjKlMnOpQrStUv');
      await p.getByRole('button', { name: 'Salva la chiave' }).click();
      await p.waitForFunction(() =>
        /SEGRETA/.test(document.querySelector('[data-testid=settings-status]').textContent),
      );
      assert.equal(await p.evaluate(() => localStorage.getItem('ih.config')), null);
      await p
        .getByLabel('Chiave pubblica del progetto')
        .fill('sb_publishable_AbCdEfGhIjKlMnOpQrSt');
      await p.getByRole('button', { name: 'Salva la chiave' }).click();
      await p.waitForFunction(() => localStorage.getItem('ih.config'));
    });
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.log(`\n${problems.length} problemi:`);
    for (const p of problems) console.log('- ' + p);
    process.exit(1);
  }
})();
