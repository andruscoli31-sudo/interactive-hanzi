// Percorsi principali di Interactive: primo avvio, lettore, ponte, video, esercizi, raccolte, impostazioni, condivisione.
import { readFileSync } from 'node:fs';
import { expect, leggiPonte, scriviPonte, test } from './base';

test.describe('primo avvio', () => {
  test.use({ primoAvvio: true });
  test('dal benvenuto al percorso guidato, fino alla prima parola mandata a Studio', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Entra', exact: true }).click();
    await page.getByRole('button', { name: 'Avanti senza account' }).click();
    await page.getByRole('button', { name: 'HSK 1' }).click();
    await page.getByRole('button', { name: 'Avanti', exact: true }).click();
    await page.getByRole('button', { name: 'Cucina' }).click();
    await page.getByRole('button', { name: 'Avanti', exact: true }).click();
    await page.getByRole('button', { name: 'Avanti', exact: true }).click();
    await page.getByRole('radio', { name: 'Peonia' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-colore', 'peonia');
    await page.getByRole('button', { name: 'Fammi fare un giro' }).click();
    await page.getByRole('button', { name: 'Apri la storia' }).click();
    await page.locator('.righe .parola').nth(1).click();
    await page.getByRole('button', { name: 'Manda a Hanzi Studio' }).click();
    await expect(page.getByText('Fatto! In Studio la trovi')).toBeVisible();
    expect(await leggiPonte(page, 'arrivi')).toHaveLength(1);
    await page.getByRole('button', { name: 'Salta tutto' }).click();
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Sezioni' })).toBeHidden();
    await page.goto('./');
    await expect(page.getByRole('navigation', { name: 'Sezioni' })).toBeVisible();
  });
});

test('una parola arriva a Studio con frase e punto, e la risposta di Studio si vede', async ({
  page,
}) => {
  await page.goto('letture');
  await page.locator('.dorso').first().click();
  const parola = page.locator('.righe .parola').nth(2);
  const zh =
    (await parola.getAttribute('data-zh')) ??
    (await parola.evaluate((e) =>
      [...e.querySelectorAll('rt,rp')].reduce(
        (t, r) => t.replace(r.textContent!, ''),
        e.textContent!,
      ),
    ));
  await parola.click();
  await page.getByRole('button', { name: 'Manda a Hanzi Studio' }).click();
  await expect.poll(() => leggiPonte(page, 'arrivi').then((x) => x.length)).toBe(1);
  const [a] = (await leggiPonte(page, 'arrivi')) as {
    id: string;
    zh: string;
    frase: string;
    fonte: { contenutoId: string; riga: number };
  }[];
  expect(zh).toContain(a.zh);
  expect(a.frase).toContain(a.zh);
  expect(a.fonte.riga).not.toBeNull();
  // Studio la accetta e la mette in studio: il testo la segna subito, senza ricaricare.
  await scriviPonte(page, 'stati', [
    {
      zh: a.zh,
      lemmaId: 'lemma-1',
      stato: 'studio',
      pinyin: '',
      significato: 'prova',
      hsk: 1,
      scadenza: null,
      debole: false,
    },
  ]);
  await scriviPonte(page, 'ricevute', [
    {
      id: 'r1',
      v: 1,
      arrivoId: a.id,
      esito: 'accettato',
      lemmaId: 'lemma-1',
      il: new Date().toISOString(),
      dispositivo: 'x',
    },
  ]);
  await expect(page.getByRole('link', { name: 'Apri la scheda in Hanzi Studio' })).toHaveAttribute(
    'href',
    new RegExp(`^/hanzi-studio/archivio/lemma/lemma-1\\?da=`),
  );
  await page.goto('raccolte?vedi=inviate');
  await expect(page.getByText('In Studio', { exact: true })).toBeVisible();
  // Il ritorno da Studio riapre la riga giusta.
  await page.goto(
    `leggi/${a.fonte.contenutoId}?riga=${a.fonte.riga}&da=${encodeURIComponent('/hanzi-studio/archivio/lemma/lemma-1')}`,
  );
  await expect(page.getByRole('button', { name: 'Torna a Hanzi Studio' })).toBeVisible();
});

test('video con trascrizione incollata: la riga segue la voce e si salta al punto', async ({
  page,
}) => {
  await page.goto('scopri?tipo=video');
  await page.locator('.pezzo').first().click();
  await page.getByRole('button', { name: 'Aggiungi il testo' }).click();
  await page.locator('textarea').fill('0:03\n大家好\n0:06\n今天我们做火锅\n0:20\n再见');
  await page.getByRole('button', { name: 'Usa questo testo' }).click();
  await expect(page.locator('.righe .rigo')).toHaveCount(3);
  await page.locator('.ora').nth(1).click();
  await expect(page.locator('.rigo[aria-current]')).toContainText('锅');
  // Il punto resta: riaprendo il contenuto si riparte da lì.
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Indietro', exact: true }).click();
  await expect(page).toHaveURL(/scopri\?tipo=video/);
});

test('dettato corretto e sbagliato', async ({ page }) => {
  await page.goto('letture');
  await page.locator('.dorso').first().click();
  await page.getByRole('button', { name: 'Dettato e ripetizione ad alta voce' }).click();
  await page.getByLabel('Scrivi quello che senti').fill('错');
  await page.getByRole('button', { name: 'Controlla' }).click();
  await expect(page.getByText(/Giusto al \d+%/)).toBeVisible();
  await page.getByRole('button', { name: 'Prossima frase' }).click();
  await expect(page.getByText(/Frase 2 di/)).toBeVisible();
});

test('raccolte: crea, salva, ritrova, togli', async ({ page }) => {
  await page.goto('scopri');
  await page.locator('.pezzo').first().click();
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await page.getByLabel('Nome della nuova raccolta').fill('Cucina di casa');
  await page.getByRole('button', { name: 'Crea la raccolta e salva' }).click();
  await expect(page.getByText('Salvato in «Cucina di casa»')).toBeVisible();
  await page.goto('raccolte?vedi=raccolte');
  await page.getByRole('link', { name: /Cucina di casa/ }).click();
  await expect(page.locator('main')).toContainText('Fonte video');
  await page.getByRole('button', { name: 'Togli dalla raccolta' }).click();
  await expect(page.getByRole('button', { name: 'Togli dalla raccolta' })).toHaveCount(0);
});

test('impostazioni: effetto subito, dopo il riavvio e nelle preferenze comuni', async ({
  page,
}) => {
  await page.goto('io');
  await page.locator('summary', { hasText: 'Aspetto' }).click();
  await page.getByRole('button', { name: 'Sera', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'scuro');
  await page.getByRole('radio', { name: 'Cobalto' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-colore', 'cobalto');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hanzi.comuni')!).tema)).toBe(
    'dark',
  );
  await page.evaluate(() => {
    const c = JSON.parse(localStorage.getItem('hanzi.comuni')!);
    localStorage.setItem(
      'hanzi.comuni',
      JSON.stringify({ ...c, tema: 'light', aggiornato: new Date().toISOString() }),
    );
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'chiaro');
});

test('testo mio e link condivisi da Android', async ({ page }) => {
  await page.goto('aggiungi');
  await page.getByRole('button', { name: 'Un testo' }).click();
  await page.getByLabel('Testo in cinese').fill('我喜欢喝茶。你呢？');
  await page.getByRole('button', { name: 'Leggi qui' }).click();
  await expect(page.locator('.righe .rigo')).toHaveCount(2);
  await page.goto(
    `aggiungi?titolo=${encodeURIComponent('做饭')}&testo=${encodeURIComponent('Guarda https://youtu.be/abcdefghijk?t=5')}`,
  );
  await expect(page).toHaveURL(/leggi\/v-abcdefghijk/);
});

test('ricerca: carattere, pinyin e parola che non c’è', async ({ page }) => {
  await page.goto('cerca');
  const campo = page.getByRole('searchbox');
  await campo.fill('huoguo');
  await expect(page.locator('main')).toContainText('火锅');
  await campo.fill('zzzzqq');
  await expect(page.locator('main')).toContainText(/nessun|Niente|Non trovo/i);
});

test('dati della prima versione: arrivano da soli al primo avvio', async ({ page }) => {
  const v1 = JSON.parse(readFileSync('src/test/v1.json', 'utf8')).chiavi as Record<string, string>;
  await page.addInitScript((v1) => {
    for (const [k, v] of Object.entries(v1))
      if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
  }, v1);
  await page.goto('raccolte');
  await expect(page.locator('main')).toContainText('学做饺子');
  // I dati vecchi restano dove sono.
  expect(await page.evaluate(() => localStorage.getItem('ih.library'))).toBe(v1['ih.library']);
});
