// Prepara la cartella `www/` con i soli file dell'app web (stessi di .github/workflows/deploy.yml) per Capacitor.
// Nessuna compilazione: l'app è statica. Uso: node scripts/build-www.mjs
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'www');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const item of ['index.html', 'manifest.webmanifest', 'src', 'icons', 'demo']) {
  if (!existsSync(join(root, item)))
    throw new Error(`Manca ${item}: esegui prima npm run dict e npm run vendor`);
  cpSync(join(root, item), join(out, item), { recursive: true });
}
console.log('www/ pronta');
