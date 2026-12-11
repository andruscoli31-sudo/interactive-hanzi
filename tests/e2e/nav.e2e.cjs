// Test end-to-end della navigazione (FASE 1 del major update): barra in basso (< 1100 px) o rail a sinistra (≥ 1100 px)
// con Feed · Raccolte · Ricerca · Impostazioni, safe area, aree di tocco, schede di Ricerca e stato del pinyin.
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
const VIEWS = ['feed', 'raccolte', 'ricerca', 'impostazioni'];
const nav = (a) => `[data-nav="${a}"]`;
const activeId = (page) =>
  page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset?.nav || '');
const noOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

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

// Controlli toccabili visibili (esclusi il link «Vai al contenuto», fuori schermo finché non ha il focus).
const INTERACTIVE =
  'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=tab]';
const visibleControls = (page) =>
  page.evaluate((sel) => {
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      if (el.classList.contains('skip-link')) continue;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (!r.width || !r.height || st.visibility === 'hidden' || st.display === 'none') continue;
      if (el.closest('[hidden]')) continue;
      // Raggiungibile al tocco: al suo centro c'è proprio lui (contenuto scorso sotto la barra fissa non lo è).
      const cx = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
      const cy = r.top + r.height / 2;
      const hit = document.elementFromPoint(cx, Math.max(cy, 0));
      out.push({
        reachable:
          cy >= 0 &&
          cy <= innerHeight &&
          Boolean(hit && (el === hit || el.contains(hit) || hit.contains(el))),
        name: (el.getAttribute('aria-label') || el.textContent || el.id || el.tagName)
          .trim()
          .slice(0, 30),
        top: r.top,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        inline: st.display === 'inline',
      });
    }
    return out;
  }, INTERACTIVE);

(async () => {
  const browser = await chromium.launch();

  console.log('Telefono 390×844');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    await test('si apre sul Feed: una sola vista visibile', async () => {
      assert.equal(await vis(page, panel('feed')), true);
      for (const a of ['raccolte', 'ricerca', 'impostazioni', 'approfondimento'])
        assert.equal(await vis(page, panel(a)), false, a);
      assert.equal(await page.title(), 'Feed · Interactive Hanzi');
      assert.equal(await page.locator(nav('feed')).getAttribute('aria-current'), 'page');
    });
    await test('barra in basso: quattro voci (Feed, Raccolte, Ricerca, Impostazioni), Approfondimento non c’è', async () => {
      const box = await page.locator('.app-nav').boundingBox();
      assert.equal(Math.round(box.y + box.height), 844);
      assert.equal(Math.round(box.width), 390);
      const labels = await page.locator('.app-nav .nav-item').allInnerTexts();
      assert.deepEqual(
        labels.map((l) => l.trim()),
        ['Feed', 'Raccolte', 'Ricerca', 'Impostazioni'],
      );
      assert.equal(await page.locator(nav('approfondimento')).count(), 0);
      for (const a of VIEWS) {
        const b = await page.locator(nav(a)).boundingBox();
        assert.ok(b.height >= 44 && b.width >= 44, `${a}: ${b.width}×${b.height}`);
      }
    });
    await test('ogni voce apre la sua vista: indirizzo, voce corrente, titolo, focus sul titolo', async () => {
      for (const a of ['raccolte', 'ricerca', 'impostazioni', 'feed']) {
        await page.click(nav(a));
        assert.equal(await vis(page, panel(a)), true, a);
        assert.equal(new URL(page.url()).hash, `#${a}`);
        assert.equal(await page.locator(nav(a)).getAttribute('aria-current'), 'page');
        assert.equal(await page.locator('[aria-current=page]').count(), 1);
        assert.equal(await page.title(), `${a[0].toUpperCase()}${a.slice(1)} · Interactive Hanzi`);
        assert.equal(await activeId(page), `h-${a}`);
        for (const other of VIEWS.filter((x) => x !== a))
          assert.equal(await vis(page, panel(other)), false, `${a} → ${other}`);
      }
    });
    await test('Indietro del browser torna alla vista precedente', async () => {
      await page.click(nav('ricerca'));
      await page.click(nav('raccolte'));
      await page.goBack();
      await page.waitForFunction(() => document.title.startsWith('Ricerca'));
      assert.equal(await vis(page, panel('ricerca')), true);
    });
    await test('il pulsante Pinyin è visibile in ogni vista, nello stesso punto, ≥ 44 px', async () => {
      const positions = [];
      for (const a of VIEWS) {
        await page.click(nav(a));
        assert.equal(await vis(page, '#pinyin-toggle'), true);
        const b = await page.locator('#pinyin-toggle').boundingBox();
        assert.ok(b.height >= 44, `altezza ${b.height}`);
        positions.push(`${Math.round(b.x)},${Math.round(b.y)}`);
      }
      assert.equal(new Set(positions).size, 1, positions.join(' | '));
    });
    await test('pinyin: nasconde/mostra e lo stato resta dopo il ricaricamento', async () => {
      const sample = () =>
        page.evaluate(() => {
          if (!document.getElementById('py-sample')) {
            const s = document.createElement('span');
            s.id = 'py-sample';
            s.className = 'pinyin';
            s.textContent = 'nǐ hǎo';
            document.querySelector('.app-main').append(s);
          }
        });
      await sample();
      assert.equal(await vis(page, '#py-sample'), true);
      assert.equal(await page.locator('#pinyin-toggle').getAttribute('aria-pressed'), 'true');
      await page.click('#pinyin-toggle');
      assert.equal(await vis(page, '#py-sample'), false);
      assert.equal(await page.locator('#pinyin-toggle').getAttribute('aria-pressed'), 'false');
      assert.equal(await page.evaluate(() => localStorage.getItem('ih.pinyin')), 'off');
      await page.reload();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.pinyin), 'off');
      assert.equal(await page.locator('#pinyin-toggle').getAttribute('aria-pressed'), 'false');
      await page.click('#pinyin-toggle');
      await page.reload();
      await sample();
      assert.equal(await vis(page, '#py-sample'), true);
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
      await p2.goto(PAGE + '#ricerca');
      assert.equal(await p2.evaluate(() => document.documentElement.dataset.pinyin), 'off');
      assert.ok(!(await p2.evaluate(() => window.__seen)).includes('on'));
      await p2.close();
      await page.evaluate(() => localStorage.removeItem('ih.pinyin'));
    });
    await test('apertura diretta da URL; hash sconosciuto o #approfondimento → Feed', async () => {
      await page.goto(PAGE + '#ricerca');
      assert.equal(await vis(page, panel('ricerca')), true);
      await page.goto(PAGE + '#impostazioni');
      assert.equal(await vis(page, panel('impostazioni')), true);
      for (const h of ['#boh', '#approfondimento']) {
        await page.goto(PAGE + h);
        assert.equal(await vis(page, panel('feed')), true, h);
        assert.equal(await vis(page, panel('approfondimento')), false, h);
      }
    });
    await test('Approfondimento non è nel Feed: nessun pannello visibile senza una parola toccata', async () => {
      assert.equal(await vis(page, panel('approfondimento')), false);
    });
    await test('nessuno scorrimento orizzontale in nessuna vista', async () => {
      for (const a of VIEWS) {
        await page.click(nav(a));
        assert.equal(await noOverflow(page), true, a);
      }
    });
    await context.close();
  }

  console.log('Safe area (telefono 390×844, 54 px sopra, 34 px sotto)');
  {
    const { context, page } = await open(browser, { width: 390, height: 844 });
    // Playwright non ha safe area: la si simula sui token che il CSS usa ovunque (--safe-top, --safe-bottom).
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--safe-top', '54px');
      document.documentElement.style.setProperty('--safe-bottom', '34px');
    });
    for (const a of VIEWS) {
      await test(`${a}: nessun controllo sotto la safe area superiore (neanche dopo lo scorrimento), barra sopra quella inferiore`, async () => {
        await page.click(nav(a));
        for (const scrollY of [0, 400]) {
          await page.evaluate((y) => window.scrollTo(0, y), scrollY);
          const bad = (await visibleControls(page)).filter((c) => c.reachable && c.top < 54);
          assert.deepEqual(
            bad.map((c) => `${c.name}@${Math.round(c.top)}`),
            [],
            `scroll ${scrollY}`,
          );
        }
        const barItems = await page
          .locator('.app-nav .nav-item')
          .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().bottom));
        assert.ok(
          barItems.every((b) => b <= 844 - 34 + 0.5),
          barItems.join(','),
        );
        await page.evaluate(() => window.scrollTo(0, 0));
      });
    }
    await test('la barra superiore con titolo e Pinyin resta sotto la safe area', async () => {
      const h = await page.locator('.app-header').boundingBox();
      const p = await page.locator('#pinyin-toggle').boundingBox();
      const t = await page.locator('.app-brand').boundingBox();
      assert.ok(p.y >= 54 && t.y >= 54, `Pinyin ${p.y}, titolo ${t.y}`);
      assert.ok(h.height >= 54 + 44, `barra ${h.height}`);
    });
    await context.close();
  }

  console.log('Aree di tocco');
  for (const [name, vp] of [
    ['telefono', { width: 390, height: 844 }],
    ['tablet verticale', { width: 834, height: 1112 }],
    ['tablet orizzontale', { width: 1180, height: 820 }],
  ]) {
    const { context, page } = await open(browser, vp);
    await test(`${name}: ogni controllo visibile misura almeno 44 px (link nel testo esclusi)`, async () => {
      const bad = [];
      for (const a of VIEWS) {
        await page.click(nav(a));
        for (const c of await visibleControls(page))
          if (!c.inline && (c.height < 43.5 || c.width < 43.5))
            bad.push(`${a}: ${c.name} ${Math.round(c.width)}×${Math.round(c.height)}`);
      }
      assert.deepEqual(bad, []);
    });
    await context.close();
  }

  console.log('Ricerca: schede');
  {
    const { context, page } = await open(
      browser,
      { width: 390, height: 844 },
      { hash: '#ricerca' },
    );
    await test('due schede «YouTube» e «Salvati»; YouTube è quella aperta', async () => {
      const tabs = await page.getByRole('tab').allInnerTexts();
      assert.deepEqual(tabs, ['YouTube', 'Salvati']);
      assert.equal(
        await page.getByRole('tab', { name: 'YouTube' }).getAttribute('aria-selected'),
        'true',
      );
      assert.equal(await page.locator('#tabpanel-youtube').isVisible(), true);
      assert.equal(await page.locator('#tabpanel-salvati').isVisible(), false);
    });
    await test('ricerca YouTube non configurata: stato chiaro, modulo disattivato', async () => {
      assert.match(
        await page.locator('[data-yt-note]').innerText(),
        /chiave pubblica|non è ancora attivata/,
      );
      assert.equal(await page.locator('#yt-q').isDisabled(), true);
    });
    await test('da tastiera: Tab raggiunge la scheda, le frecce e Home/Fine cambiano scheda', async () => {
      await page.getByRole('tab', { name: 'YouTube' }).focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(
        await page.getByRole('tab', { name: 'Salvati' }).getAttribute('aria-selected'),
        'true',
      );
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Salvati');
      assert.equal(await page.locator('#tabpanel-salvati').isVisible(), true);
      assert.equal(await page.locator('#tabpanel-youtube').isVisible(), false);
      await page.keyboard.press('ArrowRight'); // giro continuo
      assert.equal(
        await page.getByRole('tab', { name: 'YouTube' }).getAttribute('aria-selected'),
        'true',
      );
      await page.keyboard.press('End');
      assert.equal(
        await page.getByRole('tab', { name: 'Salvati' }).getAttribute('aria-selected'),
        'true',
      );
      await page.keyboard.press('Home');
      assert.equal(
        await page.getByRole('tab', { name: 'YouTube' }).getAttribute('aria-selected'),
        'true',
      );
    });
    await test('con Tab si raggiunge una sola scheda alla volta (scheda attiva), poi il pannello', async () => {
      await page.getByRole('tab', { name: 'YouTube' }).focus();
      const tabIndexes = await page.getByRole('tab').evaluateAll((t) => t.map((x) => x.tabIndex));
      assert.deepEqual(tabIndexes, [0, -1]);
    });
    await test('«Salvati» funziona anche con YouTube non configurato (messaggio per l’archivio vuoto)', async () => {
      await page.getByRole('tab', { name: 'Salvati' }).click();
      assert.match(
        await page.locator('[data-saved-results]').innerText(),
        /Ancora nulla di salvato/,
      );
      await page.fill('#saved-q', 'xyz');
      assert.equal(await page.locator('#saved-q').inputValue(), 'xyz');
    });
    await context.close();
  }

  console.log('Tablet verticale 834×1112');
  {
    const { context, page } = await open(browser, { width: 834, height: 1112 });
    await test('barra in basso come sul telefono, nessun rail; una vista alla volta', async () => {
      const box = await page.locator('.app-nav').boundingBox();
      assert.equal(Math.round(box.y + box.height), 1112);
      assert.equal(Math.round(box.width), 834);
      assert.equal(await page.locator('.app-nav .nav-item').count(), 4);
      for (const a of ['raccolte', 'ricerca', 'impostazioni']) {
        await page.click(nav(a));
        assert.equal(await vis(page, panel(a)), true, a);
        assert.equal(await vis(page, panel('feed')), false, a);
      }
    });
    await test('nessuno scorrimento orizzontale', async () =>
      assert.equal(await noOverflow(page), true));
    await context.close();

    const rm = await open(browser, { width: 834, height: 1112 }, { reducedMotion: 'reduce' });
    await test('movimento ridotto: la vista cambia subito, senza animazione', async () => {
      await rm.page.click(nav('ricerca'));
      assert.equal(await vis(rm.page, panel('ricerca')), true);
      const dur = await rm.page
        .locator(panel('ricerca'))
        .evaluate((e) => parseFloat(getComputedStyle(e).animationDuration));
      assert.ok(dur <= 0.001, String(dur));
    });
    await rm.context.close();
  }

  console.log('Rail: compare solo da 1100 px');
  for (const [w, rail] of [
    [1099, false],
    [1100, true],
    [1180, true],
    [1280, true],
  ]) {
    const { context, page } = await open(browser, { width: w, height: 820 });
    await test(`${w} px: ${rail ? 'rail a sinistra' : 'barra in basso'}`, async () => {
      const box = await page.locator('.app-nav').boundingBox();
      if (rail) {
        assert.equal(Math.round(box.x), 0);
        assert.equal(Math.round(box.width), 192);
        assert.ok(box.height > 400, `altezza ${box.height}`);
        assert.ok(box.y > 0 && box.y + box.height <= 820 + 0.5);
        const ys = await page
          .locator('.app-nav .nav-item')
          .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
        assert.deepEqual(
          [...ys].sort((a, b) => a - b),
          ys,
        ); // in colonna, nell'ordine
        assert.equal(new Set(ys).size, 4);
      } else {
        assert.equal(Math.round(box.y + box.height), 820);
        assert.equal(Math.round(box.width), 1099);
      }
    });
    if (rail) {
      await test(`${w} px: il rail ha le stesse quattro voci e il contenuto sta al centro, senza barra in basso`, async () => {
        const labels = await page.locator('.app-nav .nav-item').allInnerTexts();
        assert.deepEqual(
          labels.map((l) => l.trim()),
          ['Feed', 'Raccolte', 'Ricerca', 'Impostazioni'],
        );
        const f = await page.locator(panel('feed')).boundingBox();
        assert.equal(Math.round(f.x), 192);
        for (const a of ['raccolte', 'ricerca', 'impostazioni']) {
          await page.click(nav(a));
          assert.equal(await vis(page, panel(a)), true, a);
          assert.equal(await vis(page, panel('feed')), false, a);
          assert.equal(await page.locator(nav(a)).getAttribute('aria-current'), 'page');
        }
        assert.equal(await noOverflow(page), true);
      });
    }
    await context.close();
  }

  console.log('Desktop 1280×800');
  {
    const { context, page } = await open(browser, { width: 1280, height: 800 });
    await test('il link "Vai al contenuto" è il primo elemento raggiungibile da tastiera', async () => {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.className), 'skip-link');
      assert.equal(await vis(page, '.skip-link'), true);
      await page.keyboard.press('Enter');
      assert.equal(await activeId(page), 'h-feed');
    });
    await test('un hash di vista sposta il focus sul titolo di quella vista', async () => {
      await page.evaluate(() => (location.hash = '#ricerca'));
      await page.waitForFunction(() => document.activeElement?.id === 'h-ricerca');
    });
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} verifiche superate`);
  if (problems.length) {
    console.log('\nProblemi:\n- ' + problems.join('\n- '));
    process.exit(1);
  }
})();
