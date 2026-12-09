// Copia in src/vendor le librerie usate dal browser (nessuna build, nessun CDN).
// Uso: node scripts/sync-vendor.mjs   (richiede i pacchetti installati con npm install)
import { cpSync, copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const out = 'src/vendor/pinyin-pro';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync('node_modules/pinyin-pro/dist/esm', out, { recursive: true });
copyFileSync('node_modules/pinyin-pro/LICENSE', `${out}/LICENSE`);
writeFileSync(
  `${out}/README.md`,
  'pinyin-pro 3.29.5 (MIT), copia della build ESM. Generato da scripts/sync-vendor.mjs: non modificare a mano.\n' +
    'Stessa libreria e versione usate da Hanzi SRS.\n',
);
console.log('vendor: pinyin-pro copiato in', out);
