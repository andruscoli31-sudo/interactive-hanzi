/* global axe */
// Test end-to-end di FASE 3 + FASE 4 (rettifica): dettaglio con modello unico (media, testo, azioni) e trascrizione elastica.
// Canzone con testo incollato senza orari (+ audio solo se la fonte lo dà), articolo con testo estratto, ritorno al Feed con lo
// stesso scorrimento e gli stessi filtri, video con trascrizione a orari (lettore): sotto il player su telefono, a destra da 1100 px,
// pannello della parola, selezione su più righe → bozze + toast, axe-core. npm run e2e:content
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve, ORIGIN, openCardTitle, showFeedView } = require('./serve.cjs');

const ROOT = path.resolve(__dirname, '../..');
const AXE = path.join(ROOT, 'node_modules/axe-core/axe.min.js');
const PAGE = `${ORIGIN}/index.html`;
const FN = 'https://fn.test/feed';
const problems = [];
let passed = 0;

const OK_URL = 'https://news.example.cn/a/ok';
const SONG_URL = 'https://music.example.cn/song/1';
const SONG2_URL = 'https://music.example.cn/song/2';
const S1 = '今天天气很好，我们一起去公园散步。';
const S2 = '公园里有很多人，孩子们在玩。';
const PAGES = {
  [OK_URL]: `<html lang="zh-CN"><head><title>今天天气很好</title></head><body><article><p>${S1}</p><p>${S2}</p></article></body></html>`,
};
const LYRICS = '月亮代表我的心\n你问我爱你有多深\n\n我爱你有几分';
const T0 = Date.parse('2026-12-10T09:00:00Z');

const feedData = () => {
  const base = {
    kind: 'rss',
    category: 'news',
    enabled: true,
    last_fetched_at: Date.now(),
    metadata: {},
    version: 1,
    created_at: 1,
    updated_at: 1,
    deleted_at: null,
  };
  const item = (id, type, title, url, excerpt, i, media = null) => ({
    id,
    source_id: 's1',
    type,
    title,
    url,
    canonical_url: url,
    excerpt,
    language: 'zh-Hans',
    published_at: new Date(T0 - i * 3_600_000).toISOString(),
    added_at: T0,
    media,
    metadata: {},
    version: 1,
    guid: null,
    created_at: 1,
    updated_at: 1,
    deleted_at: null,
  });
  const filler = Array.from({ length: 24 }, (_, i) =>
    item(
      `f${i}`,
      'news',
      `补充新闻${i}`,
      `https://news.example.cn/a/f${i}`,
      '一条补充的新闻。',
      i + 5,
    ),
  );
  return {
    sources: [{ ...base, id: 's1', title: '示例报', url: 'https://news.example.cn/rss' }],
    items: [
      item('ok', 'news', '今天天气很好', OK_URL, S1, 0),
      item('song', 'music', '月亮代表我的心', SONG_URL, '一首老歌。', 1, {
        url: 'https://cdn.example.cn/a.mp3',
        type: 'audio/mpeg',
      }),
      item('song2', 'music', '甜蜜蜜', SONG2_URL, '另一首老歌。', 2),
      ...filler,
    ],
  };
};

async function installBackend(context) {
  const { handleRequest } = await import(
    path.join(ROOT, 'supabase/functions/_shared/feed-core.js')
  );
  const deps = {
    allowedOrigins: [ORIGIN],
    cacheTtlMs: 0,
    XMLParser: (await import('fast-xml-parser')).XMLParser,
    fetchFn: async (url) => {
      const html = PAGES[url];
      if (!html) return new Response('no', { status: 404 });
      return new Response(html, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  };
  await context.route(`${FN}**`, async (route) => {
    const r = route.request();
    const res = await handleRequest(
      new Request(r.url(), { method: r.method(), headers: r.headers() }),
      deps,
    );
    await route.fulfill({
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      body: Buffer.from(await res.arrayBuffer()),
    });
  });
  // Il file audio della canzone non esiste davvero: basta una risposta vuota.
  await context.route('https://cdn.example.cn/**', (route) =>
    route.fulfill({ status: 200, contentType: 'audio/mpeg', body: '' }),
  );
}

async function openFeed(browser, vp) {
  const context = await browser.newContext({ viewport: vp });
  await serve(context);
  await context.addInitScript(
    ([cfg, feed]) => {
      window.__IH_CONFIG__ = cfg;
      if (!localStorage.getItem('ih.feed')) localStorage.setItem('ih.feed', JSON.stringify(feed));
    },
    [{ feedUrl: FN, anonKey: 'anon-di-prova' }, feedData()],
  );
  await installBackend(context);
  const page = await context.newPage();
  watch(page);
  await page.goto(`${PAGE}#feed`);
  await page.waitForSelector('.feed-card--pin');
  return { context, page };
}
function watch(page) {
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_TUNNEL|ERR_FAILED/.test(m.text()))
      problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e}`));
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
const lib = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ih.library') ?? '{}'));
const openCard = async (page, title) => {
  await openCardTitle(page, title);
  await page.waitForSelector('[data-testid=detail]');
};
/** Seleziona dall'inizio della riga `from` alla fine della riga `to` (anche più righe). */
const selectRows = (page, sel, from, to) =>
  page.evaluate(
    ([s, a, b]) => {
      const els = document.querySelectorAll(s);
      const r = document.createRange();
      r.setStartBefore(els[a].firstChild ?? els[a]);
      r.setEndAfter(els[b].lastChild ?? els[b]);
      const g = getSelection();
      g.removeAllRanges();
      g.addRange(r);
    },
    [sel, from, to],
  );

(async () => {
  const browser = await chromium.launch();

  for (const [name, vp, wide] of [
    ['Telefono 390×844', { width: 390, height: 844 }, false],
    ['Tablet orizzontale 1180×820', { width: 1180, height: 820 }, true],
  ]) {
    console.log(name);
    const { context, page } = await openFeed(browser, vp);

    await test('canzone: audio solo perché la fonte lo offre; testo da incollare; nessun errore senza testo', async () => {
      await openCard(page, '月亮代表我的心');
      assert.match(new URL(page.url()).hash, /^#contenuto\//);
      assert.equal(
        await page.locator('[data-testid=detail-audio]').getAttribute('src'),
        'https://cdn.example.cn/a.mp3',
      );
      await page.waitForSelector('[data-testid=lyrics-input]');
      assert.match(await page.locator('[data-open-site]').innerText(), /^Apri sul sito/);
      assert.equal(await page.locator('.cue-time').count(), 0);
    });

    await test('incollo il testo: righe senza orari — nessuna riga attiva, nessuna riproduzione per riga', async () => {
      await page.fill('[data-testid=lyrics-input]', LYRICS);
      await page.click('[data-save-lyrics]');
      await page.waitForSelector('[data-testid=article] .word', { timeout: 60000 });
      assert.equal(await page.locator('.transcript').getAttribute('data-timed'), 'false');
      assert.equal(await page.locator('.cue-time').count(), 0);
      assert.equal(await page.locator('[data-state]').count(), 0);
      assert.equal(await page.locator('[aria-current=true]').count(), 0);
      assert.equal(await page.locator('.article-p').count(), 3);
      const before = await page.locator('audio').evaluate((a) => [a.paused, a.currentTime]);
      await page
        .locator('.art-sent')
        .nth(1)
        .click({ position: { x: 4, y: 4 } });
      await page.waitForTimeout(200);
      assert.deepEqual(
        await page.locator('audio').evaluate((a) => [a.paused, a.currentTime]),
        before,
      );
      assert.match(
        await page.locator('[data-embed-note]').innerText(),
        /resta su questo dispositivo/,
      );
    });

    await test('il testo incollato resta dopo il ricaricamento (solo sul dispositivo, non nella libreria condivisa)', async () => {
      await page.reload();
      await page.waitForSelector('[data-testid=article] .word', { timeout: 60000 });
      assert.equal(await page.locator('.article-p').count(), 3);
      const keys = await page.evaluate(() => Object.keys(localStorage));
      assert.ok(keys.includes('ih.lyrics'));
      assert.ok(!JSON.stringify(await lib(page)).includes('月亮'));
    });

    await test('parola della canzone → pannello; il testo non scorre e l’audio non si ferma né parte', async () => {
      const y0 = await page.evaluate(
        () => document.querySelector('[data-panel=feed]').scrollTop + scrollY,
      );
      await page.locator('.article-text .word', { hasText: '月亮' }).first().click();
      await page.waitForSelector('[data-testid=lex-pinyin]');
      assert.match(await page.locator('[data-testid=lex-pinyin]').innerText(), /yuèliàng/);
      assert.equal(await page.locator('audio').evaluate((a) => a.paused), true);
      await page.waitForTimeout(600);
      const box = await page.locator('[data-panel=approfondimento]').boundingBox();
      if (wide) assert.ok(box.x > vp.width / 2);
      else assert.ok(box.y > vp.height / 2);
      const y1 = await page.evaluate(
        () => document.querySelector('[data-panel=feed]').scrollTop + scrollY,
      );
      assert.ok(Math.abs(y1 - y0) <= 2);
      await page.locator('[data-lex-close]').click();
    });

    await test('selezione su più righe della canzone → bozza con frase, fonte e indirizzo + toast', async () => {
      await selectRows(page, '.art-sent', 0, 1);
      await page.waitForSelector('.sel-pop:not([hidden])');
      const pop = await page.locator('.sel-pop').boundingBox();
      assert.ok(pop.x >= 0 && pop.x + pop.width <= vp.width);
      await page.click('[data-send-draft]');
      await page.waitForSelector('.article-toasts .toast');
      assert.match(await page.locator('.article-toasts').innerText(), /bozze/i);
      const l = await lib(page);
      const d = l.drafts.find((x) => x.kind === 'sentence');
      assert.ok(d.text.includes('月亮代表我的心') && d.text.includes('你问我爱你有多深'), d.text);
      const c = l.contents.find((x) => x.id === d.content_id);
      assert.equal(c.url, SONG_URL);
      assert.equal(c.title, '月亮代表我的心');
    });

    await test('canzone senza file audio: nessun lettore, solo testo e «Apri sul sito»', async () => {
      await page.goto(`${PAGE}#feed`);
      await page.waitForSelector('.feed-card--pin');
      await openCard(page, '甜蜜蜜');
      await page.waitForSelector('[data-testid=lyrics-input]');
      assert.equal(await page.locator('audio').count(), 0);
      assert.equal(await page.locator('[data-open-site]').count(), 1);
    });

    await test('axe-core: dettaglio di canzone con testo, pannello aperto', async () => {
      await page.goto(`${PAGE}#feed`);
      await page.waitForSelector('.feed-card--pin');
      await openCard(page, '月亮代表我的心');
      await page.waitForSelector('[data-testid=article] .word', { timeout: 60000 });
      await page.locator('.article-text .word').first().click();
      await page.waitForSelector('[data-testid=lex-pinyin]');
      await page.waitForTimeout(600);
      assert.deepEqual(await axeScan(page), []);
    });

    await test('articolo: testo estratto, selezionabile; ritorno al Feed alla stessa posizione e con gli stessi filtri', async () => {
      await page.goto(`${PAGE}#feed`);
      await page.waitForSelector('.feed-card--pin');
      await showFeedView(page); // una verifica precedente ha riaperto un contenuto da «Recenti»: si resta lì finché non si cambia vista
      await page.locator('button[data-type=news]').first().click(); // filtro: solo notizie
      const nCards = await page.locator('.feed-card').count();
      const scroller = () =>
        page.evaluate(() =>
          Math.round(
            matchMedia('(min-width: 1100px)').matches
              ? document.querySelector('[data-panel=feed]').scrollTop
              : document.scrollingElement.scrollTop,
          ),
        );
      await page.evaluate(() => {
        const el = matchMedia('(min-width: 1100px)').matches
          ? document.querySelector('[data-panel=feed]')
          : document.scrollingElement;
        el.scrollTop = 500;
      });
      await page.waitForTimeout(150);
      const y = await scroller();
      assert.ok(y > 200, `scorrimento ${y}`);
      const card = page.locator('.feed-title a', { hasText: '补充新闻3' });
      await card.scrollIntoViewIfNeeded();
      // Posizione nel momento esatto del tocco (il clic può correggerla se la card è sotto l'intestazione).
      await page.evaluate(() =>
        document.addEventListener(
          'click',
          () => {
            window.__y = Math.round(
              matchMedia('(min-width: 1100px)').matches
                ? document.querySelector('[data-panel=feed]').scrollTop
                : document.scrollingElement.scrollTop,
            );
          },
          { capture: true, once: true },
        ),
      );
      await card.click();
      const yTap = await page.evaluate(() => window.__y);
      await page.waitForSelector('[data-testid=detail]');
      await page.click('[data-testid=detail] [data-go=home]');
      await page.waitForSelector('#feed-home', { state: 'visible' });
      await page.waitForTimeout(300);
      assert.equal(await page.locator('.feed-card').count(), nCards, 'stesso filtro');
      assert.equal(
        await page.locator('button[data-type=news]').first().getAttribute('aria-pressed'),
        'true',
      );
      assert.ok(
        Math.abs((await scroller()) - yTap) <= 140,
        `ritorno ${await scroller()} ≠ ${yTap}`,
      );
    });

    await context.close();
  }

  // ───────── Video / contenuto con orari: lettore con trascrizione (demo con SRT) ─────────
  for (const [name, vp, wide] of [
    ['Lettore a orari, telefono 390×844', { width: 390, height: 844 }, false],
    ['Lettore a orari, tablet verticale 834×1112', { width: 834, height: 1112 }, false],
    ['Lettore a orari, tablet orizzontale 1180×820', { width: 1180, height: 820 }, true],
  ]) {
    console.log(name);
    const context = await browser.newContext({ viewport: vp });
    await serve(context);
    const page = await context.newPage();
    watch(page);
    await page.goto(`${PAGE}#leggi/demo`);
    await page.waitForSelector('[data-testid=reader] .word', { timeout: 60000 });

    await test('trascrizione con orari: sotto il player (telefono/verticale) o a destra (da 1100 px)', async () => {
      assert.equal(await page.locator('.transcript').getAttribute('data-timed'), 'true');
      const m = await page.locator('.reader-media').boundingBox();
      const t = await page.locator('.reader-text').boundingBox();
      if (wide) assert.ok(t.x >= m.x + m.width - 1, `a destra: ${JSON.stringify({ m, t })}`);
      else assert.ok(t.y >= m.y + m.height - 1, `sotto: ${JSON.stringify({ m, t })}`);
    });

    await test('riga attiva con segno e bordo (non solo colore); toccare l’orario porta lì la riproduzione', async () => {
      await page.locator('.cue-time').nth(2).click();
      await page.waitForFunction(
        () => document.querySelector('.cue[data-state=active]')?.dataset.i === '2',
      );
      const info = await page.evaluate(() => {
        const li = document.querySelector('.cue[data-state=active]');
        const cs = getComputedStyle(li);
        const mark = getComputedStyle(li.querySelector('.cue-mark'));
        return {
          border: parseFloat(cs.borderLeftWidth),
          mark: mark.clipPath !== 'none',
          current: li.getAttribute('aria-current'),
        };
      });
      assert.ok(info.border >= 4 && info.mark && info.current === 'true', JSON.stringify(info));
    });

    await test('parola → pannello senza spostare il player e senza fermare la riproduzione', async () => {
      await page.locator('.cue-time').nth(1).click();
      const before = await page.locator('.reader-media').boundingBox();
      const playing = await page.locator('[data-testid=media]').evaluate((a) => !a.paused);
      await page.locator('.cue').nth(1).locator('.word').first().click();
      await page.waitForSelector('[data-testid=lex-pinyin]');
      await page.waitForTimeout(600);
      const after = await page.locator('.reader-media').boundingBox();
      assert.deepEqual({ ...after, y: 0 }, { ...before, y: 0 }); // il player non cambia misura né posto (la pagina può scorrere)
      assert.equal(await page.locator('[data-testid=media]').evaluate((a) => !a.paused), playing);
      const box = await page.locator('[data-panel=approfondimento]').boundingBox();
      if (wide)
        assert.ok(box.x + box.width >= vp.width - 1 && box.x > vp.width / 2, JSON.stringify(box));
      assert.equal(
        await page.locator('.lex-panel a:has-text("CC-CEDICT"), .attribution').first().isVisible(),
        true,
      );
      await page.keyboard.press('Escape');
    });

    await test('selezione su più righe → «Invia alle bozze» con frase e fonte, senza orari né traduzione', async () => {
      await selectRows(page, '.cue-zh', 0, 1);
      await page.waitForSelector('.sel-pop:not([hidden])');
      await page.click('[data-send-draft]');
      await page.waitForSelector('.article-toasts .toast');
      const l = await lib(page);
      const d = l.drafts.find((x) => x.kind === 'sentence');
      assert.ok(d, 'bozza creata');
      assert.ok(!/\d:\d\d/.test(d.text), d.text);
      assert.ok(l.contents.find((c) => c.id === d.content_id));
    });

    await test('azioni del video: «Apri su YouTube» o sul sito e «Aggiungi alle bozze»', async () => {
      assert.equal(
        await page.locator('[data-testid=reader-actions] [data-draft-content]').count(),
        1,
      );
      await page.locator('[data-draft-content]').click();
      await page.waitForFunction(() =>
        (JSON.parse(localStorage.getItem('ih.library') ?? '{}').drafts ?? []).some(
          (d) => d.kind === 'note',
        ),
      );
    });

    await test('tastiera: focus visibile su parole e orari; frecce tra le righe', async () => {
      await page.locator('.cue .word[tabindex="0"], .cue .cue-time[tabindex="0"]').first().focus();
      await page.keyboard.press('ArrowRight'); // da tastiera: il focus è «visibile»
      const outline = await page.evaluate(() => {
        const cs = getComputedStyle(document.activeElement);
        return parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== 'none';
      });
      assert.equal(outline, true);
      const first = await page.evaluate(() => document.activeElement.closest('.cue').dataset.i);
      await page.keyboard.press('ArrowDown');
      const second = await page.evaluate(() => document.activeElement.closest('.cue').dataset.i);
      assert.notEqual(first, second);
    });

    await test('axe-core: lettore con trascrizione a orari e pannello aperto', async () => {
      await page.locator('.cue .word').first().click();
      await page.waitForSelector('[data-testid=lex-pinyin]');
      await page.waitForTimeout(600);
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
