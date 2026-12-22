// Server di prova: serve la build come GitHub Pages (404.html per le rotte), con un catalogo finto.
// Con STUDIO_DIST serve anche Hanzi Studio sulla stessa origine, per provare il ponte vero.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const qui = fileURLToPath(new URL('.', import.meta.url));
const APP = {
  '/interactive-hanzi/': process.env.INTERACTIVE_DIST ?? join(qui, '../dist'),
  '/hanzi-studio/': process.env.STUDIO_DIST ?? '',
};
const TIPI = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};
createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  const base = Object.keys(APP).find((b) => p.startsWith(b) && APP[b]);
  if (!base) return r.writeHead(p === '/' ? 200 : 404).end();
  const rel = normalize(p.slice(base.length)).replace(/^(\.\.[/\\])+/, '');
  let f = join(APP[base], rel);
  if (base === '/interactive-hanzi/' && rel === 'data/catalogo.json')
    f = process.env.CATALOGO ?? join(qui, 'catalogo-finto.json');
  let stato = 200;
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) {
    f = join(APP[base], '404.html');
    stato = 404;
  }
  r.writeHead(stato, { 'content-type': TIPI[extname(f)] ?? 'application/octet-stream' }).end(
    readFileSync(f),
  );
}).listen(Number(process.env.PORTA ?? 4180), () => console.log('pronto'));
