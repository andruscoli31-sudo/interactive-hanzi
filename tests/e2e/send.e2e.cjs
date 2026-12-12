/* global axe */
// Test end-to-end della FASE 5: bozza di parola → «Invia a Hanzi» → «Copia per IA» → «Incolla risposta» → campi compilati.
// Data di creazione sempre visibile e mantenuta, invio idempotente, errori chiari senza salvataggi parziali. npm run e2e:send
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
const lib = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ih.library') || '{}'));
const item = async (page, characters) =>
  (await lib(page)).lexical_items.find((i) => i.characters === characters);

(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [
    ['Telefono 390×844', { width: 390, height: 844 }],
    ['Tablet orizzontale 1180×820', { width: 1180, height: 820 }],
  ]) {
    console.log(name);
    const context = await browser.newContext({ viewport: vp });
    await serve(context);
    const page = await context.newPage();
    page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
    page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
    await page.goto(`${PAGE}#leggi/demo`);
    await page.waitForSelector('.cue', { timeout: 60000 });

    // Due bozze di parola dal lettore (flusso reale: parola → «Aggiungi alle bozze»).
    for (const [cue, word] of [
      [4, '银行'],
      [0, '我'],
    ]) {
      if ((await page.locator('.app[data-lex=open]').count()) > 0) {
        await page.keyboard.press('Escape');
        await page.waitForSelector('.app[data-lex=closed]');
      }
      await page
        .locator(`.cue[data-i="${cue}"] .word`, { has: page.getByText(word, { exact: true }) })
        .first()
        .click();
      await page.waitForSelector('#lex-host .lex-panel');
      await page.click('[data-add-draft]');
      await page.waitForFunction(
        (n) => (JSON.parse(localStorage.getItem('ih.library') ?? '{}').drafts ?? []).length === n,
        word === '银行' ? 1 : 2,
      );
    }
    await page.goto(`${PAGE}#raccolte`);
    await page.waitForSelector('#library-app .lib-tabs');
    await page.getByRole('button', { name: 'Bozze', exact: true }).first().click();
    await page.waitForSelector('[data-testid=hanzi-bar]');

    await test('ogni bozza mostra data e ora di creazione (giorno/mese/anno e ora)', async () => {
      const dates = await page.locator('[data-testid=draft-date]').allInnerTexts();
      assert.equal(dates.length, 2);
      for (const t of dates) assert.match(t, /Creata il \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}/);
    });

    const created = (await lib(page)).drafts.map((d) => d.created_at);

    await test('«Invia a Hanzi»: la bozza risulta inviata, con campi riconosciuti e inglese provvisorio', async () => {
      await page.getByRole('button', { name: /^Invia a Hanzi \(tutte\)/ }).click();
      await page.waitForSelector('[data-sent]');
      assert.equal(await page.locator('[data-sent]').count(), 2);
      assert.match(await page.locator('.lib-live').innerText(), /2 inviate a Hanzi/);
      // Senza accesso all'account il messaggio dice che serve la sincronizzazione, e lo stato di ogni bozza è esplicito.
      assert.match(
        await page.locator('.lib-live').innerText(),
        /serve la sincronizzazione|accedi all’account|chiave pubblica/,
      );
      assert.deepEqual(
        await page.locator('[data-status]').evaluateAll((e) => e.map((x) => x.dataset.status)),
        ['to_sync', 'to_sync'],
      );
      assert.match(
        await page.locator('[data-status]').first().innerText(),
        /Inviata · da sincronizzare/,
      );
      assert.match(
        await page.locator('[data-testid=drafts-intro]').innerText(),
        /non ancora salvati/,
      );
      assert.equal(await page.getByRole('button', { name: 'Sincronizza ora' }).count(), 1);
      const it = await item(page, '银行');
      assert.ok(it.extra.hanzi.enProv.startsWith('bank'), JSON.stringify(it.extra));
      assert.equal(it.extra.hanzi.py, 'yínháng');
      assert.equal(it.extra.hanzi.it, undefined);
      assert.match(
        await page.locator('[data-testid=draft-fields]').first().innerText(),
        /Inglese \(provvisorio\)/,
      );
      assert.deepEqual(
        (await lib(page)).drafts.map((d) => d.created_at),
        created,
      );
    });

    await test('secondo invio: nessun doppione, data di creazione invariata', async () => {
      const before = await lib(page);
      await page
        .getByRole('button', { name: /^Invia a Hanzi/ })
        .first()
        .click();
      await page.waitForFunction(() =>
        /già inviate/.test(document.querySelector('.lib-live')?.textContent ?? ''),
      );
      const after = await lib(page);
      assert.equal(after.lexical_items.length, before.lexical_items.length);
      assert.equal(after.drafts.length, before.drafts.length);
      assert.deepEqual(
        after.drafts.map((d) => d.created_at),
        created,
      );
      assert.deepEqual(
        after.drafts.map((d) => d.extra.sent_at),
        before.drafts.map((d) => d.extra.sent_at),
      );
    });

    await test('«Copia per IA»: testo con le parole e il formato da restituire', async () => {
      await page.getByRole('button', { name: 'Copia per IA' }).click();
      await page.waitForSelector('[data-testid=ai-prompt]');
      const t = await page.locator('[data-testid=ai-prompt]').inputValue();
      for (const k of ['### 银行', '### 我', 'italiano:', 'esempio:', 'tag:', 'categoria:'])
        assert.ok(t.includes(k), k);
    });

    await test('«Incolla risposta» incompleta o con carattere sconosciuto: errore chiaro, nessun salvataggio parziale', async () => {
      await page.getByRole('button', { name: 'Incolla risposta' }).click();
      const area = page.locator('[data-testid=ai-answer]');
      const snap = JSON.stringify((await lib(page)).drafts);
      await area.fill('### 银行\nitaliano: banca');
      await page.getByRole('button', { name: 'Applica risposta' }).click();
      assert.match(await page.locator('[data-testid=ai-error]').innerText(), /mancano.*我/);
      await area.fill('### 银行\nitaliano: banca\n### 我\nitaliano: io\n### 苹果\nitaliano: mela');
      await page.getByRole('button', { name: 'Applica risposta' }).click();
      assert.match(
        await page.locator('[data-testid=ai-error]').innerText(),
        /non riconosciuta.*苹果/,
      );
      assert.equal(JSON.stringify((await lib(page)).drafts), snap);
    });

    await test('«Incolla risposta» completa: campi compilati nelle bozze e passati alla parola (solo dove vuoti)', async () => {
      await page
        .locator('[data-testid=ai-answer]')
        .fill(
          '### 银行\npinyin: yínháng\nitaliano: banca\nesempio: 我们去银行。\ntag: soldi, città\ncategoria: luoghi\n\n### 我\npinyin: wǒ\nitaliano: io\nesempio: 我是学生。\ntag: pronomi\ncategoria: grammatica',
        );
      await page.getByRole('button', { name: 'Applica risposta' }).click();
      await page.waitForFunction(() => !document.querySelector('[data-testid=ai-error]'));
      const fields = await page.locator('[data-testid=draft-fields]').first().innerText();
      assert.match(fields, /Italiano\s+banca/);
      assert.match(fields, /Tag\s+soldi, città/);
      assert.match(fields, /Categoria\s+luoghi/);
      assert.doesNotMatch(fields, /provvisorio/); // c'è l'italiano: l'inglese provvisorio non si mostra più
      const it = await item(page, '银行');
      assert.equal(it.extra.hanzi.it, 'banca');
      assert.deepEqual(it.extra.hanzi.tags, ['soldi', 'città']);
      assert.deepEqual(
        (await lib(page)).drafts.map((d) => d.created_at),
        created,
      );
    });

    await test('accessibilità: schermata Bozze con campi e barra di invio', async () => {
      assert.deepEqual(await axeScan(page), []);
    });
    await context.close();
  }
  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.error(`\n${problems.length} problemi:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
})();
