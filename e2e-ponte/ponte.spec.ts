// Le due app vere insieme: parola mandata, accettata, stato che torna, incontri, ritorno al punto esatto, preferenze comuni.
import { expect, leggiPonte, scriviPonte, test } from '../e2e/base';
import type { Page } from '@playwright/test';

const S = 'http://localhost:4180/hanzi-studio/';
const I = 'http://localhost:4180/interactive-hanzi/';
test.setTimeout(60_000);

/** Manda a Studio una parola di una storia e restituisce il suo arrivo. */
async function manda(page: Page) {
  await page.goto(`${I}letture`);
  await page.locator('.dorso').first().click();
  await page.locator('.righe .parola').nth(2).click();
  await page.getByRole('button', { name: 'Manda a Hanzi Studio' }).click();
  await expect.poll(async () => (await leggiPonte(page, 'arrivi')).length).toBe(1);
  const [a] = (await leggiPonte(page, 'arrivi')) as {
    zh: string;
    frase: string;
    fonte: { contenutoId: string; titolo: string };
  }[];
  return a;
}

test('andata: arriva nelle Bozze, si accetta, e Interactive la riconosce; ritorno al punto', async ({
  page,
}) => {
  const a = await manda(page);
  const lettura = page.url();
  await page.goto(`${S}bozze?vista=arrivi`);
  const arrivo = page.getByTestId('arrival');
  await expect(arrivo).toHaveCount(1);
  await expect(arrivo.locator('h3')).toHaveText(a.zh);
  await expect(arrivo).toContainText(a.fonte.titolo);
  await arrivo.getByRole('button', { name: 'Modifica' }).click();
  await arrivo.getByLabel('Significato in italiano').fill('prova del ponte');
  await arrivo.getByRole('button', { name: 'Accetta' }).click();
  await expect(page.getByText(`${a.zh} è nell'archivio.`)).toBeVisible();

  // In Studio la scheda ricorda dove è stata vista; «Rileggi» torna su quel punto.
  await page.goto(`${S}archivio`);
  await page
    .getByRole('link', { name: new RegExp(a.zh) })
    .first()
    .click();
  const visti = page.getByTestId('encounters');
  await expect(visti).toContainText(a.fonte.titolo);
  const scheda = page.url();
  await visti.getByRole('link', { name: 'Rileggi in quel punto' }).click();
  await expect(page).toHaveURL(/interactive-hanzi/);
  await expect(page.locator('.righe')).toBeVisible();
  // Il testo mostra lo stato della parola in Studio, non solo col colore.
  await expect.poll(async () => (await leggiPonte(page, 'stati')).map((s) => s.zh)).toContain(a.zh);
  await page.getByRole('button', { name: 'Torna a Hanzi Studio' }).first().click();
  await expect(page).toHaveURL(scheda);
  expect(lettura).toContain('/interactive-hanzi/');
});

test('ritorno: dalla scheda al mondo reale e indietro; a metà ripasso si riprende la stessa carta', async ({
  page,
}) => {
  const a = await manda(page);
  // Altre tre parole dallo stesso testo, per avere una sessione di più carte.
  const altre = [
    ['火锅', 'huǒguō', 'pentola mongola'],
    ['地铁', 'dìtiě', 'metropolitana'],
    ['香蕉', 'xiāngjiāo', 'banana'],
  ];
  await scriviPonte(
    page,
    'arrivi',
    altre.map(([zh, pinyin, significatoIt], k) => ({
      ...a,
      id: `altra-${k}`,
      zh,
      pinyin,
      significatoIt,
    })),
  );
  await page.goto(`${S}bozze?vista=arrivi`);
  await expect(page.getByTestId('arrival')).toHaveCount(4);
  await page.getByRole('button', { name: 'Accetta tutto' }).click();
  await expect(page.getByText('4 parole accettate.')).toBeVisible();

  // Senza il gioco degli abbinamenti, che metterebbe le quattro parole in una carta sola.
  await page.evaluate(
    () =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open('hanzi-studio');
        r.onerror = () => ko(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction('settings', 'readwrite');
          tx.objectStore('settings').put({ key: 'srs.matching', value: false });
          tx.oncomplete = () => (r.result.close(), ok());
        };
      }),
  );
  await page.goto(`${S}allenamento/sessione?c=recognition`);
  // Prima si risponde a una carta: tornando non deve ricomparire.
  const zh = page.locator('.session__card .hanzi').first();
  const prima = (await zh.innerText()).trim();
  await page.locator('.exercise__prompt').click();
  await page.getByRole('button', { name: /^Bene/ }).click();
  await expect(zh).not.toHaveText(prima);
  const carta = (await zh.innerText()).trim();
  const avanzamento = await page.locator('.session__progress').innerText();
  await page.getByRole('button', { name: 'Approfondisci' }).first().click();
  await page.locator('.encounters .to-interactive').click();
  await expect(page).toHaveURL(/interactive-hanzi\/parola/);
  await page.getByRole('button', { name: 'Torna a Hanzi Studio' }).first().click();
  await expect(page).toHaveURL(/riprendi=1/);
  await expect(zh).toHaveText(carta);
  await expect(page.locator('.session__progress')).toHaveText(avanzamento);
});

test('da Interactive verso Studio resta il ritorno; il consiglio e le preferenze sono comuni', async ({
  page,
}) => {
  await page.goto(I);
  await expect.poll(async () => (await leggiPonte(page, 'vetrina')).length).toBe(1);
  await page.goto(`${S}?da=${encodeURIComponent('/interactive-hanzi/letture')}`);
  await expect(page.getByTestId('interactive-card').locator('strong')).toHaveText(
    /[\u4e00-\u9fff]/,
  );
  await page.getByTestId('news-card').getByRole('button', { name: 'Non ora' }).click();
  await page.goto(`${S}archivio`);
  await page.getByRole('button', { name: /modalità scura/ }).click();
  await page.getByTestId('return-bar').getByRole('link').click();
  await expect(page).toHaveURL(`${I}letture`);
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme))
    .toBe('dark');
  await page.goto(S);
  await expect(page.getByTestId('news-card')).toHaveCount(0);
  await expect(page.getByTestId('return-bar')).toHaveCount(0);
});
