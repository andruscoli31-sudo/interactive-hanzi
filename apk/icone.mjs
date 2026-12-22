// Icone Android dalle icone «maschera» delle due app (sfondo pieno fino ai bordi). Si rilancia solo se cambiano i disegni.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const sharp = createRequire(import.meta.url)('sharp');
const res = fileURLToPath(new URL('./android/app/src/main/res/', import.meta.url));
const da = {
  interactive: fileURLToPath(new URL('../public/icone/icona-maschera-512.png', import.meta.url)),
  studio: process.argv[2],
};
if (!da.studio) throw new Error('uso: node icone.mjs <icon-maskable-512.png di Hanzi Studio>');
const lati = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
for (const [d, lato] of Object.entries(lati)) {
  mkdirSync(`${res}mipmap-${d}`, { recursive: true });
  for (const [nome, file] of Object.entries(da))
    await sharp(file).resize(lato, lato).png().toFile(`${res}mipmap-${d}/ic_${nome}_disegno.png`);
}
