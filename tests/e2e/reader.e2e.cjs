/* global axe */
// Test end-to-end della PARTE 4: lettore con audio di prova sincronizzato all'SRT, quattro modalità,
// pannello lessicale senza interrompere la riproduzione, salvataggio, ripetizione, collegamento esterno e axe-core (WCAG 2.2 AA).
// Richiede Chromium (npm run e2e:reader). Nessun server: i file passano da tests/e2e/serve.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const problems = [];
let passed = 0;

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 834, height: 1112 },
  desktop: { width: 1280, height: 800 },
  landscape: { width: 1180, height: 820 }, // tablet orizzontale: rail + trascrizione a destra
};

async function open(browser, vp, hash = '#leggi/demo', { theme } = {}) {
  const context = await browser.newContext({ viewport: VIEWPORTS[vp], acceptDownloads: false });
  await serve(context);
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
  await page.goto(PAGE + hash);
  if (theme) await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
  await page.waitForSelector('.cue');
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

const media = (page) =>
  page.evaluate(() => {
    const m = document.querySelector('[data-testid=media]');
    return { t: m.currentTime, paused: m.paused, rate: m.playbackRate };
  });
const activeCue = (page) =>
  page.evaluate(() => document.querySelector('.cue[data-state=active]')?.dataset.i ?? null);
const visible = (page, sel) => page.locator(sel).first().isVisible();
const pyShown = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('.word-py');
    const s = getComputedStyle(w);
    return s.display !== 'none' && s.visibility !== 'hidden';
  });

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

// Da 1100 px il pannello della parola copre la colonna della trascrizione (non sposta nulla): per toccare un'altra parola lo si chiude.
const closeLex = async (page) => {
  if ((await page.locator('.app[data-lex=open]').count()) > 0) {
    await page.keyboard.press('Escape');
    await page.waitForSelector('.app[data-lex=closed]');
  }
};

async function axeScan(page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return r.violations.map(
      (v) =>
        `${v.id} (${v.impact}): ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    );
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('Desktop 1280×800: sincronizzazione, modalità, pannello, salvataggio');
  {
    const { context, page } = await open(browser, 'desktop');
    await test('SRT e audio di prova: la frase attiva segue il suono', async () => {
      assert.equal(await page.locator('.cue').count(), 7);
      assert.equal(await activeCue(page), null); // 0:00 < 0:00,500
      await page.click('[data-play]');
      await page.waitForFunction(
        () => document.querySelector('[data-testid=media]').currentTime > 1,
      );
      assert.equal(await activeCue(page), '0');
      assert.equal(await page.locator('.cue[aria-current=true]').count(), 1);
    });
    await test('timestamp cliccabile: salta alla frase e il suono la raggiunge', async () => {
      await page.locator('.cue-time').nth(2).click(); // 0:09
      await page.waitForFunction(
        () => document.querySelector('.cue[data-state=active]')?.dataset.i === '2',
      );
      const m = await media(page);
      assert.ok(m.t >= 9.4 && m.t < 14, `t=${m.t}`);
    });
    await test('stati distinguibili: attiva, già ascoltata e successiva', async () => {
      const s = await page.evaluate(() =>
        [...document.querySelectorAll('.cue')].map((c) => c.dataset.state),
      );
      assert.deepEqual(s.slice(0, 4), ['past', 'past', 'active', 'future']);
      const borders = await page.evaluate(() =>
        [0, 2, 3].map((i) => {
          const c = getComputedStyle(document.querySelectorAll('.cue')[i]);
          return `${c.borderLeftStyle}/${c.borderLeftWidth}`;
        }),
      );
      assert.equal(new Set(borders).size, 3, borders.join(', ')); // tre aspetti diversi senza dipendere dal colore
    });
    await test('il pannello lessicale non interrompe la riproduzione', async () => {
      const before = await media(page);
      await page.locator('.cue[data-i="0"] .word').nth(1).click(); // 我 (wǒ)
      await page.waitForTimeout(700);
      const after = await media(page);
      assert.equal(after.paused, false);
      assert.ok(after.t > before.t, `${before.t} → ${after.t}`);
      assert.equal(await visible(page, '#lex-host .lex-panel'), true);
      assert.match(await page.locator('#lex-host .lex-word').innerText(), /我/);
      assert.equal(await page.locator('#lex-host [data-testid=lex-pinyin]').innerText(), 'wǒ');
    });
    await test('Aggiungi a Hanzi: salva, poi segnala il duplicato senza ricrearlo', async () => {
      await page.click('[data-add-hanzi]');
      assert.match(await page.locator('[data-testid=lex-status]').innerText(), /aggiunta a Hanzi/);
      assert.equal(await page.locator('[data-add-hanzi]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('[data-add-hanzi]').innerText(), 'In Hanzi');
      await page.click('[data-add-hanzi]');
      assert.match(await page.locator('[data-testid=lex-status]').innerText(), /nessun duplicato/);
      const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('ih.library')));
      assert.equal(lib.lexical_items.length, 1);
      assert.equal(lib.occurrences.length, 1);
      assert.ok(lib.occurrences[0].timestamp_ms >= 0 && lib.occurrences[0].segment_ref);
    });
    await test('stessa parola in un’altra frase: nuovo contesto, nessuna parola doppia', async () => {
      await closeLex(page);
      await page
        .locator('.cue')
        .nth(2)
        .locator('.word', { has: page.getByText('我', { exact: true }) })
        .first()
        .click();
      await page.click('[data-add-hanzi]');
      assert.match(await page.locator('[data-testid=lex-status]').innerText(), /nuovo contesto/);
      const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('ih.library')));
      assert.equal(lib.lexical_items.length, 1);
      assert.equal(lib.occurrences.length, 2);
    });
    await test('"Vai al punto" riporta alla frase d’origine', async () => {
      // Il pannello può coprire la colonna: l'orario si attiva da tastiera/programmaticamente.
      await page
        .locator('.cue-time')
        .nth(5)
        .evaluate((b) => b.click());
      await page.waitForFunction(
        () => document.querySelector('.cue[data-state=active]')?.dataset.i === '5',
      );
      await page.click('[data-jump]');
      await page.waitForFunction(
        () => document.querySelector('.cue[data-state=active]')?.dataset.i === '2',
      );
    });
    await test('Esc chiude il pannello e il focus torna alla parola', async () => {
      await page.locator('.word').first().focus();
      await page.keyboard.press('Enter');
      assert.equal(await visible(page, '#lex-host .lex-panel'), true);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#lex-host .lex-panel').count(), 0);
      assert.equal(
        await page.evaluate(() => document.activeElement.classList.contains('word')),
        true,
      );
    });

    await test('modalità Immersione: solo cinese', async () => {
      await page.click('[data-mode=immersione]');
      assert.equal(await pyShown(page), false);
      assert.equal(await visible(page, '.cue-tr'), false);
      assert.equal(await visible(page, '.word-zh'), true);
    });
    await test('modalità Supporto: cinese + pinyin', async () => {
      await page.click('[data-mode=supporto]');
      assert.equal(await pyShown(page), true);
      assert.equal(await visible(page, '.cue-tr'), false);
    });
    await test('modalità Completa: cinese + pinyin + traduzione', async () => {
      await page.click('[data-mode=completa]');
      assert.equal(await pyShown(page), true);
      assert.equal(await visible(page, '.cue-tr'), true);
      assert.equal(await page.locator('[data-mode=completa]').getAttribute('aria-pressed'), 'true');
    });
    await test('modalità Personalizzata: livelli indipendenti, mai tutti spenti', async () => {
      await page.click('[data-mode=personalizzata]');
      assert.equal(await visible(page, '[data-layer=zh]'), true);
      assert.equal(await page.locator('[data-layer=tr]').isChecked(), false); // predefinito: cinese + pinyin
      await page.uncheck('[data-layer=py]');
      assert.equal(await visible(page, '.cue-tr'), false);
      assert.equal(await pyShown(page), false);
      await page.locator('[data-layer=zh]').click(); // l'ultimo livello non si spegne
      assert.equal(await page.locator('[data-layer=zh]').isChecked(), true);
      await page.check('[data-layer=tr]');
      await page.uncheck('[data-layer=zh]');
      assert.equal(await visible(page, '.word-zh'), false);
      assert.equal(await visible(page, '.cue-tr'), true);
      await page.check('[data-layer=zh]');
      await page.check('[data-layer=py]');
      await page.click('[data-mode=completa]');
    });
    await test('pinyin "solo al tocco": nascosto finché non si interagisce', async () => {
      await page.locator('.reader-options summary').click();
      await page.click('[data-placement=tocco]');
      assert.equal(await pyShown(page), false);
      await page.locator('.word').first().hover();
      assert.equal(await pyShown(page), true);
      await page.click('[data-placement=sopra]');
      assert.equal(await pyShown(page), true);
    });
    await test('il pulsante Pinyin globale nasconde il pinyin anche nel lettore', async () => {
      await page.click('#pinyin-toggle');
      assert.equal(await pyShown(page), false);
      await page.click('#pinyin-toggle');
      assert.equal(await pyShown(page), true);
    });
    await test('le preferenze di lettura restano dopo il ricaricamento', async () => {
      await page.click('[data-mode=supporto]');
      await page.click('[data-size=lg]');
      await page.reload();
      await page.waitForSelector('.cue');
      assert.equal(await page.locator('[data-mode=supporto]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('.reader').getAttribute('data-reader-size'), 'lg');
      await page.click('[data-mode=completa]');
      await page.locator('.reader-options summary').click();
      await page.click('[data-size=md]');
    });
    await test('ripeti frase: la riproduzione resta dentro la frase', async () => {
      await page.locator('.cue-time').nth(1).click(); // 0:05 – 0:09
      await page.waitForFunction(
        () => document.querySelector('.cue[data-state=active]')?.dataset.i === '1',
      );
      await page.click('[data-loop]');
      assert.equal(await page.locator('[data-loop]').getAttribute('aria-pressed'), 'true');
      const seen = [];
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(700);
        seen.push((await media(page)).t);
      }
      assert.ok(
        seen.every((t) => t >= 4.9 && t < 9.3),
        seen.join(', '),
      );
      assert.equal((await activeCue(page)) === '1' || (await activeCue(page)) === null, true);
      await page.click('[data-loop]');
    });
    await test('ripeti segmento: inizio, fine, ripetizione, stop', async () => {
      await page.locator('.cue-time').nth(0).click();
      await page.click('[data-segment]');
      assert.match(await page.locator('[data-segment-status]').innerText(), /inizio/);
      await page.locator('.cue-time').nth(1).click();
      await page.click('[data-segment]');
      assert.match(await page.locator('[data-segment-status]').innerText(), /Segmento ripetuto/);
      assert.equal(await page.locator('[data-segment]').getAttribute('aria-pressed'), 'true');
      await page.click('[data-segment]');
      assert.equal(await page.locator('[data-segment]').getAttribute('aria-pressed'), 'false');
    });
    await test('velocità: cambia e arriva al lettore audio', async () => {
      await page.click('[data-rate]');
      assert.equal((await media(page)).rate, 1.25);
      assert.match(await page.locator('[data-rate]').getAttribute('aria-label'), /1\.25/);
      for (let i = 0; i < 4; i++) await page.click('[data-rate]');
      assert.equal((await media(page)).rate, 1); // giro completo: 1.25 → 1.5 → 0.5 → 0.75 → 1
    });
    await test('play/pausa e barra di posizione con valore leggibile', async () => {
      if (!(await media(page)).paused) await page.click('[data-play]');
      assert.equal((await media(page)).paused, true);
      await page.click('[data-play]');
      await page.waitForFunction(() => !document.querySelector('[data-testid=media]').paused);
      await page.click('[data-play]');
      assert.equal((await media(page)).paused, true);
      await page.locator('[data-seek]').fill('20000');
      await page.waitForFunction(
        () => Math.abs(document.querySelector('[data-testid=media]').currentTime - 20) < 0.3,
      );
      assert.match(
        await page.locator('[data-seek]').getAttribute('aria-valuetext'),
        /^0:20 di 0:3\d$/,
      );
      assert.equal(await activeCue(page), '4');
    });
    await test('tastiera: frecce nella trascrizione (un solo punto di tabulazione)', async () => {
      assert.equal(await page.locator('.transcript [tabindex="0"]').count(), 1);
      await page.locator('.cue-time').first().focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(
        await page.evaluate(() => document.activeElement.classList.contains('word')),
        true,
      );
      await page.keyboard.press('ArrowDown');
      assert.equal(
        await page.evaluate(() => document.activeElement.closest('.cue').dataset.i),
        '1',
      );
      await page.keyboard.press('Home');
      assert.equal(
        await page.evaluate(() => document.activeElement.classList.contains('cue-time')),
        true,
      );
      assert.equal(await page.locator('.transcript [tabindex="0"]').count(), 1);
    });
    await test('scorrimento manuale sospende il seguire; "Torna alla frase attuale" lo riprende', async () => {
      await page.click('[data-play]');
      await page.locator('.reader-text').hover();
      await page.mouse.wheel(0, 300);
      await page.waitForSelector('.reader-follow', { state: 'visible' });
      await page.click('.reader-follow');
      assert.equal(await visible(page, '.reader-follow'), false);
      await page.click('[data-play]');
    });
    await test('nessuna richiesta a siti esterni, nessun errore in console', async () => {
      assert.deepEqual(
        problems.filter((p) => /^console/.test(p)),
        [],
      );
    });
    await context.close();
  }

  console.log('Collegamento esterno (incorporamento non consentito)');
  {
    const { context, page } = await open(browser, 'desktop', '#leggi/demo-esterno');
    await test('scheda con collegamento chiaro; comandi di riproduzione nascosti', async () => {
      const a = page.locator('[data-testid=external-card] a');
      assert.equal(await a.getAttribute('href'), 'https://example.com/video-di-prova');
      assert.equal(await a.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(await visible(page, '.player'), false);
    });
    await test('il contesto lessicale resta: parole selezionabili e salvabili', async () => {
      await page.locator('.word').nth(1).click();
      assert.equal(await visible(page, '#lex-host .lex-panel'), true);
      await page.click('[data-add-hanzi]');
      const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('ih.library')));
      assert.equal(lib.contents[0].url, 'https://example.com/video-di-prova');
      assert.equal(lib.occurrences[0].timestamp_ms, 500);
    });
    await test('"Vai al punto" apre l’originale in una nuova scheda', async () => {
      await page.evaluate(() => {
        window.__opened = [];
        window.open = (...a) => (window.__opened.push(a), null);
      });
      await page.click('[data-jump]');
      const [[url, , features]] = await page.evaluate(() => window.__opened);
      assert.equal(url, 'https://example.com/video-di-prova');
      assert.match(features, /noopener/);
    });
    await context.close();
  }

  console.log('Importazione SRT/VTT dal dispositivo');
  {
    const context = await browser.newContext({ viewport: VIEWPORTS.desktop });
    await serve(context);
    const page = await context.newPage();
    await page.goto(PAGE);
    await test('media + VTT scelti dall’utente: il lettore si apre con le frasi', async () => {
      await page.setInputFiles('#import-file', [
        {
          name: 'mio-audio.wav',
          mimeType: 'audio/wav',
          buffer: fs.readFileSync(path.join(ROOT, 'demo/lezione.wav')),
        },
        {
          name: 'mio.vtt',
          mimeType: 'text/vtt',
          buffer: Buffer.from('WEBVTT\n\n00:01.000 --> 00:03.000\n你好吗？\nCome stai?\n'),
        },
      ]);
      await page.waitForSelector('.cue');
      assert.equal(await page.locator('.cue').count(), 1);
      assert.match(await page.locator('.reader-titles .title').innerText(), /mio-audio/);
    });
    await test('senza file audio/video: messaggio chiaro, nessun lettore', async () => {
      await page.goto(PAGE + '#feed');
      await page.setInputFiles('#import-file', [
        {
          name: 'solo.srt',
          mimeType: 'text/plain',
          buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n你好\n'),
        },
      ]);
      assert.match(await page.locator('#import-msg').innerText(), /audio o video/);
    });
    await context.close();
  }

  console.log('Telefono 390×844: video sopra, foglio dal basso');
  {
    const { context, page } = await open(browser, 'phone');
    await page.click('[data-play]');
    await test('comandi sopra, trascrizione sotto', async () => {
      const m = await page.locator('.reader-media').boundingBox();
      const t = await page.locator('.reader-text').boundingBox();
      assert.ok(m.y < t.y && Math.abs(m.x - t.x) < 2, `media y=${m.y}, testo y=${t.y}`);
    });
    await test('il pannello è un foglio ≤ 40% dell’altezza, sopra la barra; il tasto play resta libero', async () => {
      await page.locator('.cue[data-state=active] .word').first().click();
      await page.waitForTimeout(400);
      const p = await page.locator('[data-panel=approfondimento]').boundingBox();
      const nav = await page.locator('.app-nav').boundingBox();
      assert.ok(p.height <= 844 * 0.4 + 1, `h=${p.height}`);
      assert.ok(Math.abs(p.y + p.height - nav.y) < 2);
      const free = await page.evaluate(() => {
        const r = document.querySelector('[data-play]').getBoundingClientRect();
        const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return Boolean(el.closest('[data-play]'));
      });
      assert.equal(free, true);
      assert.equal((await media(page)).paused, false);
    });
    await test('nessuno scorrimento orizzontale', async () => {
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    });
    await test('X chiude il foglio e riporta il focus alla parola', async () => {
      await page.click('[data-lex-close]');
      assert.equal(await page.locator('#lex-host .lex-panel').count(), 0);
      assert.equal(
        await page.evaluate(() => document.activeElement.classList.contains('word')),
        true,
      );
    });
    await test('visitare un’altra vista (Ricerca): riproduzione continua; Feed riporta al lettore', async () => {
      await page.click('[data-nav=ricerca]');
      await page.waitForTimeout(300);
      assert.equal((await media(page)).paused, false);
      assert.equal(await visible(page, '[data-panel=approfondimento]'), false);
      await page.click('[data-nav=feed]');
      assert.match(page.url(), /#leggi\/demo$/);
      assert.equal(await visible(page, '.reader'), true);
    });
    await test('Indietro: dal lettore all’elenco, e la riproduzione si ferma', async () => {
      await page.click('.reader-head [data-go=home]');
      assert.equal(await visible(page, '#feed-home'), true);
      assert.equal(await page.locator('[data-testid=media]').count(), 0);
      assert.match(page.url(), /#feed$/);
    });
    await context.close();
  }

  console.log('Tablet 834×1112: foglio dal basso, sopra la barra');
  {
    const { context, page } = await open(browser, 'tablet');
    await test('il foglio sale dal basso sopra la barra; la riproduzione continua e il player non si sposta', async () => {
      await page.click('[data-play]');
      const media0 = await page.locator('.reader-media').boundingBox();
      await page.locator('.word').first().click();
      await page.waitForTimeout(600);
      const sheet = await page.locator('[data-panel=approfondimento]').boundingBox();
      const nav = await page.locator('.app-nav').boundingBox();
      assert.ok(sheet.y > 1112 / 2 && sheet.y + sheet.height <= nav.y + 1, JSON.stringify(sheet));
      assert.deepEqual(
        { ...(await page.locator('.reader-media').boundingBox()), y: 0 },
        { ...media0, y: 0 },
      ); // la pagina può scorrere per mostrare la parola: conta la misura, non la y
      assert.equal((await media(page)).paused, false);
    });
    await context.close();
  }

  console.log('Tablet verticale 834×1112: trascrizione sotto il player');
  {
    const { context, page } = await open(browser, 'tablet');
    await test('player in alto, trascrizione sotto, a tutta larghezza (non a lato)', async () => {
      const m = await page.locator('.reader-media').boundingBox();
      const t = await page.locator('.reader-text').boundingBox();
      assert.ok(t.y >= m.y + m.height - 2, `media fino a ${m.y + m.height}, testo da ${t.y}`);
      assert.ok(Math.abs(m.x - t.x) < 2 && Math.abs(m.width - t.width) < 2);
    });
    await test('senza una parola toccata il pannello della parola non c’è', async () => {
      assert.equal(await visible(page, '[data-panel=approfondimento]'), false);
    });
    await context.close();
  }

  console.log('Tablet orizzontale 1180×820: rail, player a sinistra, trascrizione a destra');
  {
    const { context, page } = await open(browser, 'landscape');
    await test('rail a sinistra, player e trascrizione affiancati (trascrizione a destra)', async () => {
      const rail = await page.locator('.app-nav').boundingBox();
      const m = await page.locator('.reader-media').boundingBox();
      const t = await page.locator('.reader-text').boundingBox();
      assert.equal(Math.round(rail.width), 192);
      assert.ok(m.x >= rail.x + rail.width, 'player dopo il rail');
      assert.ok(t.x >= m.x + m.width - 2, `player fino a ${m.x + m.width}, trascrizione da ${t.x}`);
      assert.equal(Math.round(t.width), 360);
      assert.ok(Math.abs(t.y - m.y) < 80, `stessa altezza: ${m.y} / ${t.y}`);
    });
    await test('toccare una parola apre una colonna a destra; il lettore resta leggibile', async () => {
      await page.locator('.word').first().click();
      await page.waitForTimeout(500);
      const side = await page.locator('[data-panel=approfondimento]').boundingBox();
      const m = await page.locator('.reader-media').boundingBox();
      assert.equal(Math.round(side.x + side.width), 1180);
      assert.equal(Math.round(side.width), 360);
      assert.ok(m.x + m.width <= side.x + 1);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    });
    await test('Escape chiude il pannello e la colonna sparisce', async () => {
      await page.keyboard.press('Escape');
      assert.equal(await visible(page, '[data-panel=approfondimento]'), false);
    });
    await context.close();
  }

  console.log('Segmentazione e dizionario (CC-CEDICT, jieba)');
  const POLY_VTT =
    'WEBVTT\n\n00:01.000 --> 00:03.000\n头发很长。\nHa i capelli lunghi.\n\n00:04.000 --> 00:06.000\n他长大了。\nÈ cresciuto.\n\n00:07.000 --> 00:09.000\n请还书。\nRestituisci il libro.\n\n00:10.000 --> 00:12.000\n他行不行？\nCe la fa?\n';
  const openPoly = async (context) => {
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
    await page.goto(PAGE);
    await page.setInputFiles('#import-file', [
      {
        name: 'poli.wav',
        mimeType: 'audio/wav',
        buffer: fs.readFileSync(path.join(ROOT, 'demo/lezione.wav')),
      },
      { name: 'poli.vtt', mimeType: 'text/vtt', buffer: Buffer.from(POLY_VTT) },
    ]);
    await page.waitForSelector('.cue');
    return page;
  };
  {
    const { context, page } = await open(browser, 'desktop');
    await test('jieba e dizionario caricati: nessun avviso di ripiego', async () => {
      assert.equal(
        await page.locator('.reader-text > p.gloss', { hasText: 'Non sono riuscito' }).count(),
        0,
      );
    });
    await test('parole separate da jieba: 今天天气 → 今天 + 天气', async () => {
      const w = await page.locator('.cue').nth(3).locator('.word-zh').allInnerTexts();
      assert.deepEqual(w, ['今天', '天气', '很', '好']);
    });
    await test('tocco su 银行: pannello con pinyin, significato CC-CEDICT, esempi e attribuzione', async () => {
      await page
        .locator('.cue')
        .nth(4)
        .locator('.word', { has: page.getByText('银行', { exact: true }) })
        .click();
      assert.equal(await page.locator('[data-testid=lex-pinyin]').innerText(), 'yínháng');
      assert.match(await page.locator('[data-testid=lex-meaning]').innerText(), /bank/);
      assert.match(
        await page.locator('[data-testid=lex-meaning]').innerText(),
        /Classificatore: 家 \(jiā\)/,
      );
      assert.equal((await page.locator('[data-testid=lex-examples] li').count()) >= 3, true); // parole con 银行 + altre frasi
      const link = page.locator('.attribution a').first();
      assert.equal(await link.getAttribute('href'), 'https://cc-cedict.org/wiki/');
      assert.match(await page.locator('.attribution').innerText(), /CC BY-SA 4\.0/);
      assert.equal(await visible(page, '.attribution'), true);
    });
    await test('还是 è letto háishì', async () => {
      await closeLex(page);
      await page
        .locator('.cue')
        .nth(5)
        .locator('.word', { has: page.getByText('还是', { exact: true }) })
        .click();
      assert.equal(await page.locator('[data-testid=lex-pinyin]').innerText(), 'háishì');
    });
    await test('altre frasi dello stesso contenuto: tocco e salto al punto', async () => {
      await closeLex(page);
      await page
        .locator('.cue')
        .nth(2)
        .locator('.word', { has: page.getByText('我', { exact: true }) })
        .first()
        .click();
      const items = page.locator('[data-testid=lex-examples] .lex-jump');
      assert.ok((await items.count()) >= 1);
      await items.first().click();
      await page.waitForFunction(() => document.querySelector('.cue[data-state=active]'));
    });
    await context.close();
  }
  {
    const context = await browser.newContext({ viewport: VIEWPORTS.desktop });
    await serve(context);
    const page = await openPoly(context);
    await test('polifonia 长: le due letture compaiono, quella del contesto per prima', async () => {
      await page
        .locator('.cue')
        .nth(0)
        .locator('.word', { has: page.getByText('长', { exact: true }) })
        .click();
      const pills = page.locator('[data-testid=lex-readings] button');
      assert.ok((await pills.count()) >= 2);
      assert.match(await pills.first().innerText(), /^cháng · nel contesto$/);
      assert.match(await page.locator('[data-testid=lex-readings]').innerText(), /zhǎng/);
      assert.equal(await page.locator('[data-testid=lex-pinyin]').innerText(), 'cháng');
    });
    await test('scegliere un’altra lettura cambia pinyin e significato e si salva con quella lettura', async () => {
      await page.locator('[data-reading=zhang3]').click();
      assert.equal(await page.locator('[data-testid=lex-pinyin]').innerText(), 'zhǎng');
      assert.match(
        await page.locator('[data-testid=lex-meaning]').innerText(),
        /grow|chief|elder|senior/,
      );
      assert.equal(
        await page.locator('[data-reading=zhang3]').getAttribute('aria-pressed'),
        'true',
      );
      await page.click('[data-add-hanzi]');
      const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('ih.library')));
      assert.deepEqual(
        lib.lexical_items.map((i) => i.pinyin_key),
        ['zhang3'],
      );
    });
    await test('长 in 他长大了 è zhǎng; 还 in 请还书 è huán; 行 in 他行不行 è xíng', async () => {
      const readingOfWord = async (cueIdx, word) => {
        await closeLex(page);
        await page
          .locator('.cue')
          .nth(cueIdx)
          .locator('.word', { has: page.getByText(word, { exact: true }) })
          .first()
          .click();
        return page.locator('[data-testid=lex-pinyin]').innerText();
      };
      assert.equal(await page.locator('.cue').nth(1).locator('.word-py').first().innerText(), 'tā');
      assert.match(
        await page.locator('.cue').nth(1).locator('.word').nth(1).innerText(),
        /zhǎngdà/,
      );
      assert.equal(await readingOfWord(2, '还'), 'huán');
      assert.equal(await readingOfWord(3, '行'), 'xíng');
      const hang = page.locator('[data-reading=hang2]');
      assert.equal(await hang.count(), 1); // anche háng è tra le letture possibili
    });
    await test('pannello con letture multiple: nessuna violazione WCAG (axe)', async () => {
      await page.waitForTimeout(600); // fine dell'animazione del pannello (400 ms): axe non deve misurare a metà
      assert.deepEqual(await axeScan(page), []);
    });
    await context.close();
  }
  {
    const context = await browser.newContext({ viewport: VIEWPORTS.phone });
    await serve(context);
    await context.route('**/cedict.tsv', (r) => r.abort());
    const page = await context.newPage();
    await page.goto(PAGE + '#leggi/demo');
    await page.waitForSelector('.cue');
    await test('dizionario non raggiungibile: il lettore funziona e lo dice chiaramente', async () => {
      assert.match(
        await page.locator('.reader-text > p.gloss').first().innerText(),
        /Non sono riuscito a caricare il dizionario/,
      );
      await page.locator('.word').nth(1).click();
      assert.match(
        await page.locator('[data-testid=lex-meaning]').innerText(),
        /dizionario non è stato caricato/,
      );
      assert.equal(await visible(page, '[data-add-hanzi]'), true);
    });
    await context.close();
  }

  console.log('Accessibilità WCAG 2.2 AA (axe-core, controllo automatico)');
  for (const theme of ['dark', 'light']) {
    for (const vp of ['phone', 'desktop']) {
      const { context, page } = await open(browser, vp, '#leggi/demo', { theme });
      await test(`lettore ${theme} ${vp}: nessuna violazione`, async () => {
        await page.click('[data-play]');
        await page.waitForTimeout(800);
        await page.click('[data-play]');
        assert.deepEqual(await axeScan(page), []);
      });
      await test(`lettore ${theme} ${vp} con il pannello aperto: nessuna violazione`, async () => {
        await page.locator('.word').nth(1).click();
        await page.waitForTimeout(500);
        assert.deepEqual(await axeScan(page), []);
      });
      await test(`lettore ${theme} ${vp} modalità Personalizzata e pinyin al tocco`, async () => {
        await closeLex(page);
        await page.click('[data-mode=personalizzata]');
        await page.locator('.reader-options summary').click();
        await page.click('[data-placement=tocco]');
        assert.deepEqual(await axeScan(page), []);
      });
      await context.close();
    }
  }
  {
    const { context, page } = await open(browser, 'phone', '#leggi/demo-esterno');
    await test('scheda del collegamento esterno: nessuna violazione', async () => {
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
