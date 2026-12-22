// Mette le build di Studio e di Interactive nella cartella dell'APK, sotto gli stessi percorsi del sito.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const qui = fileURLToPath(new URL('.', import.meta.url));
const APP = {
  'interactive-hanzi': process.env.INTERACTIVE_DIST ?? join(qui, '../dist'),
  'hanzi-studio': process.env.STUDIO_DIST ?? join(qui, '../../hanzi-studio/dist'),
};
const www = join(qui, 'www');
rmSync(www, { recursive: true, force: true });
mkdirSync(www);
for (const [nome, da] of Object.entries(APP)) {
  const pagina = join(da, 'index.html');
  if (!existsSync(pagina)) throw new Error(`Manca la build di ${nome} in ${da}`);
  const html = readFileSync(pagina, 'utf8');
  if (!html.includes(`/${nome}/`))
    throw new Error(`${nome}: build con un percorso diverso da /${nome}/`);
  cpSync(da, join(www, nome), {
    recursive: true,
    filter: (f) => !/([\\/])(sw\.js|workbox-[^\\/]+\.js|404\.html|registerSW\.js)$|\.map$/.test(f),
  });
  writeFileSync(
    join(www, nome, 'index.html'),
    html.replace(/<head[^>]*>/, (h) => `${h}\n    <script src="/nativo.js"></script>`),
  );
}
cpSync(join(qui, 'nativo.js'), join(www, 'nativo.js'));
// La prima pagina è vuota: MainActivity apre subito la sezione dell'icona toccata.
writeFileSync(
  join(www, 'index.html'),
  '<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Hanzi</title><meta name="color-scheme" content="light dark"></head><body></body></html>\n',
);
console.log('Pronte le due app in apk/www');
