// Service worker (PARTE 11): l'app funziona senza rete.
// - Installazione: salva i file dell'app elencati in precache-manifest.json (generato al deploy: npm run precache).
// - Pagine e file dell'app: prima la cache, poi la rete; la pagina si apre sempre, anche offline. Gli aggiornamenti
//   arrivano con il nuovo service worker (versione = impronta dei file).
// - Dizionario, librerie e caratteri: si salvano man mano che servono, o tutti con il messaggio PREPARE.
// - Richieste ad altri siti (database, funzione feed, YouTube): MAI intercettate né salvate (dati personali).
// - Un nuovo service worker aspetta il consenso della pagina (SKIP_WAITING) prima di sostituire quello in uso.
// Logica testata in tests/offline.test.js (ambiente simulato).
'use strict';

const PREFIX = 'ih-shell-';

function createWorker(scope, caches, fetchFn) {
  const origin = scope.location.origin;
  const base = new URL('./', scope.location.href).href;
  let manifest = null;
  let cacheName = null;

  const abs = (p) => new URL(p, base).href;
  async function loadManifest() {
    const res = await fetchFn(abs('precache-manifest.json'), { cache: 'no-store' });
    if (!res.ok) throw new Error(`precache-manifest.json: ${res.status}`);
    manifest = await res.json();
    cacheName = `${PREFIX}${manifest.version}`;
    return manifest;
  }
  async function ready() {
    if (manifest) return manifest;
    // Riavvio del worker: si ricava la versione dalla cache più recente.
    const names = (await caches.keys()).filter((k) => k.startsWith(PREFIX));
    try {
      return await loadManifest();
    } catch (e) {
      if (!names.length) throw e;
      cacheName = names[names.length - 1];
      manifest = { version: cacheName.slice(PREFIX.length), core: [], heavy: [], fonts: [] };
      return manifest;
    }
  }

  async function addAll(urls, onProgress) {
    const cache = await caches.open(cacheName);
    let done = 0;
    for (const u of urls) {
      if (!(await cache.match(abs(u)))) {
        const res = await fetchFn(abs(u), { cache: 'reload' });
        if (!res.ok) throw new Error(`${u}: ${res.status}`);
        await cache.put(abs(u), res);
      }
      done += 1;
      onProgress?.(done, urls.length);
    }
  }

  async function broadcast(msg) {
    for (const c of await scope.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
  }

  async function status() {
    const m = await ready().catch(() => null);
    if (!m)
      return {
        version: null,
        core: 0,
        coreTotal: 0,
        heavy: 0,
        heavyTotal: 0,
        fonts: 0,
        fontsTotal: 0,
      };
    const cache = await caches.open(cacheName);
    const have = async (list) => {
      let n = 0;
      for (const u of list) if (await cache.match(abs(u))) n += 1;
      return n;
    };
    const keys = await cache.keys();
    const fontsCached = keys.filter((r) => new URL(r.url).pathname.includes('/src/fonts/')).length;
    return {
      version: m.version,
      core: await have(m.core),
      coreTotal: m.core.length,
      heavy: await have(m.heavy),
      heavyTotal: m.heavy.length,
      fonts: fontsCached,
      fontsTotal: m.fonts.length,
      bytes: m.bytes ?? null,
    };
  }

  // ───── Richieste ─────
  /** Quali richieste gestisce il worker: GET dello stesso sito. Tutto il resto passa dritto in rete. */
  function handles(req) {
    if (req.method !== 'GET') return false;
    const u = new URL(req.url);
    return (
      u.origin === origin &&
      !u.pathname.endsWith('/sw.js') &&
      !u.pathname.endsWith('/precache-manifest.json')
    );
  }

  async function rangeFromCache(req, res) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
    if (!m) return res;
    const buf = await res.arrayBuffer();
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), buf.byteLength - 1) : buf.byteLength - 1;
    return new Response(buf.slice(start, end + 1), {
      status: 206,
      headers: {
        'Content-Type': res.headers.get('Content-Type') ?? 'application/octet-stream',
        'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
        'Content-Length': String(end - start + 1),
        'Accept-Ranges': 'bytes',
      },
    });
  }

  async function respond(req) {
    await ready().catch(() => null);
    const cache = cacheName ? await caches.open(cacheName) : null;
    const u = new URL(req.url);
    if (req.mode === 'navigate') {
      // Pagina: la versione salvata (coerente con gli script salvati); se manca, la rete.
      const page = cache && ((await cache.match(abs('index.html'))) ?? (await cache.match(base)));
      return page ?? fetchFn(req);
    }
    const hit = cache && (await cache.match(req.url));
    if (hit) return req.headers.get('range') ? rangeFromCache(req, hit) : hit;
    const res = await fetchFn(req);
    // Salva man mano ciò che arriva dall'app (caratteri, dizionario…): risposte complete e riuscite.
    if (cache && res.ok && res.status === 200 && u.origin === origin)
      cache.put(req.url, res.clone()).catch(() => {});
    return res;
  }

  scope.addEventListener('install', (e) =>
    e.waitUntil(
      (async () => {
        const m = await loadManifest();
        await addAll(m.core);
      })().catch(() => {
        /* senza manifest (sviluppo) l'app funziona comunque online */
      }),
    ),
  );

  scope.addEventListener('activate', (e) =>
    e.waitUntil(
      (async () => {
        await ready().catch(() => null);
        for (const k of await caches.keys())
          if (k.startsWith(PREFIX) && k !== cacheName) await caches.delete(k);
        await scope.clients.claim();
      })(),
    ),
  );

  scope.addEventListener('fetch', (e) => {
    if (handles(e.request)) e.respondWith(respond(e.request));
  });

  scope.addEventListener('message', (e) => {
    const type = e.data?.type;
    const reply = (msg) => (e.ports?.[0] ? e.ports[0].postMessage(msg) : broadcast(msg));
    if (type === 'SKIP_WAITING') scope.skipWaiting();
    else if (type === 'STATUS') e.waitUntil(status().then((s) => reply({ type: 'STATUS', ...s })));
    else if (type === 'PREPARE')
      e.waitUntil(
        (async () => {
          try {
            const m = await ready();
            const all = [...m.core, ...m.heavy, ...m.fonts];
            await addAll(all, (done, total) => broadcast({ type: 'PROGRESS', done, total }));
            await broadcast({ type: 'PREPARED', ...(await status()) });
          } catch (err) {
            await broadcast({ type: 'PREPARE_ERROR', message: String(err.message ?? err) });
          }
        })(),
      );
    else if (type === 'CLEAR')
      e.waitUntil(
        (async () => {
          for (const k of await caches.keys()) if (k.startsWith(PREFIX)) await caches.delete(k);
          manifest = null;
          await broadcast({ type: 'CLEARED' });
        })(),
      );
  });

  return { handles, respond, status, ready, abs };
}

if (typeof module !== 'undefined') module.exports = { createWorker, PREFIX };
else createWorker(self, caches, (...a) => fetch(...a));
