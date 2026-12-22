// Accessibilità (axe, WCAG 2.2 AA), niente sbordi, telefono e tablet, giorno e sera; uso senza rete.
import { createRequire } from 'node:module';
import { expect, leggiPonte, test } from './base';

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const PAGINE = [
  './',
  'scopri',
  'letture',
  'libreria',
  'raccolte',
  'cerca?q=火锅',
  'aggiungi',
  'parola/火锅',
  'io',
  'io/diario',
  'guida',
  'LETTORE',
];
for (const [nome, viewport, tema] of [
  ['telefono di giorno', { width: 390, height: 844 }, 'light'],
  ['telefono di sera', { width: 390, height: 844 }, 'dark'],
  ['tablet di giorno', { width: 1024, height: 768 }, 'light'],
] as const)
  test.describe(nome, () => {
    test.use({ viewport });
    for (const p of PAGINE)
      test(`accessibile e senza sbordi: ${p}`, async ({ page }) => {
        await page.addInitScript(
          (tema) =>
            localStorage.setItem(
              'hanzi.comuni',
              JSON.stringify({
                tema,
                pinyin: true,
                testo: 100,
                minuti: 15,
                insieme: true,
                aggiornato: '2026-12-22T00:00:00Z',
              }),
            ),
          tema,
        );
        await page.goto(p === 'LETTORE' ? 'letture' : p);
        if (p === 'LETTORE') {
          await page.locator('.dorso').first().click();
          await expect(page.locator('.righe .rigo').first()).toBeVisible();
        }
        if (p === 'io')
          for (const s of await page.locator('details > summary').all()) await s.click();
        await expect(page.locator('main')).toBeVisible();
        await page.waitForTimeout(1200);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          'sbordo',
        ).toBeLessThanOrEqual(0);
        await page.addScriptTag({ path: axe });
        // Le parole con il pinyin sopra si escludono solo perché axe legge il ruby («今jīn天tiān») come testo diverso dal nome «今天, jīntiān».
        const r = await page.evaluate(() =>
          (
            globalThis as unknown as {
              axe: {
                run(
                  d: unknown,
                  o: unknown,
                ): Promise<{
                  violations: { id: string; nodes: { html: string; failureSummary: string }[] }[];
                }>;
              };
            }
          ).axe
            .run(
              { exclude: [['.parola']] },
              { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
            )
            .then((x) =>
              x.violations.map(
                (v) =>
                  `${v.id}: ${v.nodes
                    .slice(0, 3)
                    .map((n) => `${n.html.slice(0, 140)} — ${n.failureSummary.split('\n')[1]}`)
                    .join(' | ')}`,
              ),
            ),
        );
        expect(r).toEqual([]);
      });
  });

test('senza rete: app, letture e dizionario funzionano', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // Prima apertura con la rete: testo e dizionario entrano nella memoria del telefono.
  await page.goto('letture');
  await page.locator('.dorso').first().click();
  await page.locator('.righe .parola').nth(2).click();
  await expect(page.getByRole('button', { name: 'Manda a Hanzi Studio' })).toBeVisible();
  await page.waitForTimeout(2500);
  await context.setOffline(true);
  await page.goto('letture');
  await page.locator('.dorso').nth(1).click();
  await page.locator('.righe .parola').nth(3).click();
  await expect(page.getByRole('button', { name: 'Manda a Hanzi Studio' })).toBeVisible();
  await page.getByRole('button', { name: 'Manda a Hanzi Studio' }).click();
  await expect.poll(() => leggiPonte(page, 'arrivi').then((x) => x.length)).toBe(1);
});

test('il testo che scorre non passa sotto l’ora del telefono', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 44, bottom: 24 } });
  await page.goto('letture');
  await expect(page.locator('.testata').first()).toBeVisible();
  expect((await page.locator('.testata').first().boundingBox())!.y).toBeGreaterThanOrEqual(44);
  await page.evaluate(() => window.scrollTo(0, 500));
  const fascia = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('.telaio')!, '::before');
    return [
      s.position,
      s.top,
      s.height,
      s.backgroundColor === getComputedStyle(document.body).backgroundColor,
    ];
  });
  expect(fascia).toEqual(['fixed', '0px', '44px', true]);
});
