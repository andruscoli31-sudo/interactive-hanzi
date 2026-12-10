// Elenco dei file per l'uso offline (PARTE 11): precache-manifest.json. La versione è l'impronta di tutti i file:
// cambia se cambia anche un solo byte, così il service worker rinnova la cache. Uso: npm run precache
// Un test (tests/offline.test.js) verifica che il file committato sia aggiornato.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const rel = (root, f) => relative(root, f).split(sep).join('/');

export function buildManifest(root = ROOT) {
  const files = ['index.html', 'manifest.webmanifest', 'src', 'icons', 'demo']
    .flatMap((p) => (statSync(join(root, p)).isDirectory() ? walk(join(root, p)) : [join(root, p)]))
    .map((f) => rel(root, f))
    .filter((f) => !f.endsWith('.DS_Store'))
    .sort();
  const hash = createHash('sha256');
  const size = {};
  for (const f of files) {
    const b = readFileSync(join(root, f));
    hash.update(f).update(b);
    size[f] = b.length;
  }
  const isFont = (f) => f.startsWith('src/fonts/');
  const isHeavy = (f) => f.startsWith('src/dict/cedict') || f.startsWith('src/vendor/');
  const pick = (fn) => files.filter(fn);
  return {
    version: hash.digest('hex').slice(0, 12),
    // Subito all'installazione: l'app e ciò che serve a leggere con il lettore.
    core: pick((f) => !isFont(f) && !isHeavy(f)),
    // Dizionario CC-CEDICT e librerie di segmentazione/pinyin (~8 MB): si scaricano con «Prepara per l'uso offline» o alla prima apertura.
    heavy: pick(isHeavy),
    // Caratteri: si salvano man mano che servono, o tutti con «Prepara per l'uso offline».
    fonts: pick(isFont),
    bytes: {
      core: pick((f) => !isFont(f) && !isHeavy(f)).reduce((n, f) => n + size[f], 0),
      heavy: pick(isHeavy).reduce((n, f) => n + size[f], 0),
      fonts: pick(isFont).reduce((n, f) => n + size[f], 0),
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const m = buildManifest();
  writeFileSync(join(ROOT, 'precache-manifest.json'), `${JSON.stringify(m, null, 1)}\n`);
  console.log(
    `precache-manifest.json: v${m.version}, ${m.core.length} file base, ${m.heavy.length} pesanti, ${m.fonts.length} caratteri`,
  );
}
