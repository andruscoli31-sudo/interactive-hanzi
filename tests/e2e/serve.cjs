// Serve i file del progetto a Playwright via intercettazione delle richieste (nessun server da avviare).
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const ORIGIN = 'http://app.local';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
};

async function serve(context) {
  await context.route(`${ORIGIN}/**`, (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      return route.fulfill({ status: 404, body: 'not found' });
    }
    const body = fs.readFileSync(file);
    const contentType = TYPES[path.extname(file)] || 'application/octet-stream';
    // Chromium chiede intervalli di byte per i media: senza 206 non permette di spostarsi nel file.
    const range = /^bytes=(\d*)-(\d*)$/.exec(route.request().headers().range ?? '');
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
      return route.fulfill({
        status: 206,
        body: body.subarray(start, end + 1),
        headers: {
          'content-type': contentType,
          'accept-ranges': 'bytes',
          'content-range': `bytes ${start}-${end}/${body.length}`,
        },
      });
    }
    route.fulfill({ body, headers: { 'content-type': contentType, 'accept-ranges': 'bytes' } });
  });
}

module.exports = { serve, ORIGIN };
