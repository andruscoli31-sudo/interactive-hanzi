// Genera le icone: porta della luna con il carattere 茶 (glifo di Noto Serif SC, licenza OFL, convertito in immagine con Chromium).
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const cartella = 'node_modules/@fontsource-variable/noto-serif-sc/files/';
const css = readFileSync(
  'node_modules/@fontsource-variable/noto-serif-sc/index.css',
  'utf8',
).replace(/url\(\.\/files\/([^)]+)\)/g, (_, f) =>
  readdirSync(cartella).includes(f)
    ? `url(data:font/woff2;base64,${readFileSync(cartella + f).toString('base64')})`
    : `url(${f})`,
);
const disegno = (pieno) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" ${pieno ? '' : 'rx="112"'} fill="#1F6153"/>
<circle cx="256" cy="256" r="${pieno ? 168 : 196}" fill="#F6EFDF"/>
<text x="256" y="${pieno ? 330 : 342}" text-anchor="middle" font-family="Noto Serif SC Variable" font-weight="800" font-size="${pieno ? 210 : 246}" fill="#1F6153">茶</text></svg>`;
mkdirSync('public/icone', { recursive: true });
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
});
const p = await b.newPage();
for (const [nome, lato, pieno] of [
  ['icona-192', 192, false],
  ['icona-512', 512, false],
  ['icona-maschera-512', 512, true],
  ['icona-mela-180', 180, true],
]) {
  await p.setViewportSize({ width: lato, height: lato });
  await p.setContent(
    `<style>${css}*{margin:0}svg{display:block;width:100vw}</style>${disegno(pieno)}`,
  );
  await p.evaluate(() =>
    document.fonts
      .load('800 200px "Noto Serif SC Variable"', '茶')
      .then(() => document.fonts.ready),
  );
  await p.screenshot({ path: `public/icone/${nome}.png`, omitBackground: true });
}
// Nel file SVG il carattere resta disegnato dal sistema: la forma dell'icona è la porta con il sigillo.
writeFileSync(
  'public/icone/icona.svg',
  disegno(false).replace('Noto Serif SC Variable', "'Noto Serif SC','Songti SC',serif"),
);
await b.close();
