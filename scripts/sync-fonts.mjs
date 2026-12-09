// Copia in src/fonts i font self-hosted (nessuna richiesta a CDN) e genera src/styles/fonts.css.
// Uso: node scripts/sync-fonts.mjs   (richiede i pacchetti @fontsource installati)
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const NM = 'node_modules';
const OUT = 'src/fonts';
mkdirSync(OUT, { recursive: true });

const sources = [
  // [css, sottoinsiemi tenuti]: latin-ext serve ai toni del pinyin (ǎ ǔ ǖ ...).
  [`${NM}/@fontsource-variable/geist/wght.css`, ['latin', 'latin-ext']],
  [`${NM}/@fontsource-variable/inter/wght.css`, ['latin', 'latin-ext']],
  [`${NM}/@fontsource-variable/noto-sans-sc/wght.css`, null], // tutti: unicode-range li carica a richiesta
  [`${NM}/@fontsource/ibm-plex-mono/400.css`, ['latin', 'latin-ext']],
  [`${NM}/@fontsource/ibm-plex-mono/500.css`, ['latin', 'latin-ext']],
];

let css = '/* Generato da scripts/sync-fonts.mjs: non modificare a mano. */\n';
for (const [file, subsets] of sources) {
  const dir = file.slice(0, file.lastIndexOf('/'));
  const text = readFileSync(file, 'utf8');
  for (const block of text.match(/\/\*[^*]*\*\/\s*@font-face\s*\{[^}]*\}/g) ?? []) {
    if (/font-style:\s*italic/.test(block)) continue;
    if (subsets && !subsets.some((s) => new RegExp(`-${s}-`).test(block.match(/\/\*(.*?)\*\//)[1])))
      continue;
    const url = block.match(/url\(\.\/files\/([^)]+\.woff2)\)\s*format\('(woff2[^']*)'\)/);
    if (!url) continue;
    copyFileSync(join(dir, 'files', url[1]), join(OUT, url[1]));
    css += block.replace(/src:[^;]+;/, `src: url(../fonts/${url[1]}) format('${url[2]}');`) + '\n';
  }
}
writeFileSync('src/styles/fonts.css', css);
console.log('fonts.css generato');
