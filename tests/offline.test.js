import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildManifest } from '../scripts/build-precache.mjs';

// sw.js è uno script classico (non un modulo): lo si esegue in un contesto isolato che espone `module`.
const sandbox = { module: { exports: {} }, URL, Response, Headers, Request };
vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), sandbox);
const { createWorker, PREFIX } = sandbox.module.exports;
const BASE = 'https://app.example/';

// Ambiente simulato: CacheStorage in memoria, rete con elenco di file, scope con ascoltatori.
function setup({ files, online = true, manifest }) {
  const stores = new Map();
  const mkCache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (r) => m.get(typeof r === 'string' ? r : r.url)?.clone(),
      put: async (r, res) => m.set(typeof r === 'string' ? r : r.url, res),
      keys: async () => [...m.keys()].map((url) => ({ url })),
    };
  };
  const caches = {
    open: async (n) => mkCache(n),
    keys: async () => [...stores.keys()],
    delete: async (n) => stores.delete(n),
  };
  const net = { online, calls: [] };
  const fetchFn = async (r) => {
    const url = typeof r === 'string' ? r : r.url;
    net.calls.push(url);
    if (!net.online) throw new TypeError('Failed to fetch');
    if (url === `${BASE}precache-manifest.json`)
      return manifest ? new Response(JSON.stringify(manifest)) : new Response('', { status: 404 });
    const path = url.replace(BASE, '');
    return path in files ? new Response(files[path]) : new Response('no', { status: 404 });
  };
  const L = {};
  const posted = [];
  const scope = {
    location: new URL(BASE + 'sw.js'),
    addEventListener: (t, fn) => (L[t] = fn),
    skipWaiting: () => (scope.skipped = true),
    clients: {
      claim: async () => (scope.claimed = true),
      matchAll: async () => [{ postMessage: (m) => posted.push(m) }],
    },
  };
  const w = createWorker(scope, caches, fetchFn);
  const wait = async (fn, ev) => {
    let p;
    fn({ ...ev, waitUntil: (x) => (p = x) });
    await p;
  };
  const request = (url, o = {}) => ({
    url,
    method: 'GET',
    mode: 'cors',
    ...o,
    headers: new Headers(o.headers),
  });
  const fetchEvent = async (req) => {
    let p = null;
    L.fetch({ request: req, respondWith: (x) => (p = x) });
    return p ? p : undefined;
  };
  return { w, L, caches, stores, net, posted, scope, wait, request, fetchEvent };
}

const FILES = {
  'index.html': '<html>v1</html>',
  'src/app.js': 'app v1',
  'src/dict/cedict.tsv': 'dizionario',
  'src/fonts/a.woff2': 'font-a',
  'src/fonts/b.woff2': 'font-b',
  'demo/lezione.wav': '0123456789',
};
const MANIFEST = {
  version: 'v1',
  core: ['index.html', 'src/app.js', 'demo/lezione.wav'],
  heavy: ['src/dict/cedict.tsv'],
  fonts: ['src/fonts/a.woff2', 'src/fonts/b.woff2'],
};

describe('elenco dei file per l’offline', () => {
  it('separa base, pesanti e caratteri; versione stabile e sensibile ai contenuti', () => {
    const m = buildManifest();
    expect(m.core).toContain('index.html');
    expect(m.core).toContain('src/app.js');
    expect(m.core.some((f) => f.startsWith('src/fonts/') || f.startsWith('src/vendor/'))).toBe(
      false,
    );
    expect(m.heavy.some((f) => f.startsWith('src/dict/cedict'))).toBe(true);
    expect(m.heavy.some((f) => f.startsWith('src/vendor/'))).toBe(true);
    expect(m.fonts.length).toBeGreaterThan(50);
    expect(m.version).toMatch(/^[0-9a-f]{12}$/);
    expect(buildManifest().version).toBe(m.version);
    expect(m.core).not.toContain('sw.js');
  });
});

describe('service worker', () => {
  let t;
  beforeEach(() => (t = setup({ files: FILES, manifest: MANIFEST })));

  it('all’installazione salva solo i file base', async () => {
    await t.wait(t.L.install, {});
    const names = await t.caches.keys();
    expect(names).toEqual([`${PREFIX}v1`]);
    expect([...t.stores.get(`${PREFIX}v1`).keys()].sort()).toEqual(
      ['demo/lezione.wav', 'index.html', 'src/app.js'].map((p) => BASE + p).sort(),
    );
  });
  it('senza manifest (sviluppo) l’installazione non fallisce e non salva nulla', async () => {
    const d = setup({ files: FILES, manifest: null });
    await d.wait(d.L.install, {});
    expect(await d.caches.keys()).toEqual([]);
  });

  it('offline: la pagina e i file salvati si aprono lo stesso', async () => {
    await t.wait(t.L.install, {});
    t.net.online = false;
    const page = await t.fetchEvent(t.request(BASE, { mode: 'navigate' }));
    expect(await (await page).text()).toBe('<html>v1</html>');
    const js = await t.fetchEvent(t.request(BASE + 'src/app.js'));
    expect(await (await js).text()).toBe('app v1');
  });
  it('un file non ancora salvato si scarica e poi resta disponibile offline', async () => {
    await t.wait(t.L.install, {});
    const r = await (await t.fetchEvent(t.request(BASE + 'src/fonts/a.woff2'))).text();
    expect(r).toBe('font-a');
    await new Promise((res) => setTimeout(res, 0));
    t.net.online = false;
    expect(await (await t.fetchEvent(t.request(BASE + 'src/fonts/a.woff2'))).text()).toBe('font-a');
    await expect(t.fetchEvent(t.request(BASE + 'src/fonts/b.woff2'))).rejects.toThrow(
      'Failed to fetch',
    ); // mai salvato: offline fallisce
  });
  it('le risposte di errore non si salvano', async () => {
    await t.wait(t.L.install, {});
    const res = await t.fetchEvent(t.request(BASE + 'src/manca.js'));
    expect((await res).status).toBe(404);
    await new Promise((r) => setTimeout(r, 0));
    expect(await t.stores.get(`${PREFIX}v1`).get(BASE + 'src/manca.js')).toBeUndefined();
  });
  it('NON intercetta altri siti (database, feed, YouTube) né richieste diverse da GET', async () => {
    await t.wait(t.L.install, {});
    expect(await t.fetchEvent(t.request('https://x.supabase.co/rest/v1/saves'))).toBeUndefined();
    expect(await t.fetchEvent(t.request('https://www.youtube.com/iframe_api'))).toBeUndefined();
    expect(await t.fetchEvent(t.request(BASE + 'src/app.js', { method: 'POST' }))).toBeUndefined();
    expect(await t.fetchEvent(t.request(BASE + 'sw.js'))).toBeUndefined();
    expect(await t.fetchEvent(t.request(BASE + 'precache-manifest.json'))).toBeUndefined();
  });
  it('l’audio salvato supporta le richieste a intervalli (spostarsi nel file)', async () => {
    await t.wait(t.L.install, {});
    t.net.online = false;
    const res = await await t.fetchEvent(
      t.request(BASE + 'demo/lezione.wav', { headers: { range: 'bytes=2-5' } }),
    );
    expect(res.status).toBe(206);
    expect(await res.text()).toBe('2345');
    expect(res.headers.get('Content-Range')).toBe('bytes 2-5/10');
  });

  it('PREPARE scarica tutto (dizionario e caratteri) con avanzamento, poi STATUS lo conferma', async () => {
    await t.wait(t.L.install, {});
    await t.wait(t.L.message, { data: { type: 'PREPARE' } });
    const last = t.posted.filter((m) => m.type === 'PROGRESS').at(-1);
    expect(last).toMatchObject({ done: 6, total: 6 });
    const done = t.posted.find((m) => m.type === 'PREPARED');
    expect(done).toMatchObject({
      version: 'v1',
      core: 3,
      heavy: 1,
      heavyTotal: 1,
      fonts: 2,
      fontsTotal: 2,
    });
  });
  it('PREPARE senza rete: errore chiaro, nulla di rotto', async () => {
    await t.wait(t.L.install, {});
    t.net.online = false;
    t.posted.length = 0;
    await t.wait(t.L.message, { data: { type: 'PREPARE' } });
    expect(t.posted.some((m) => m.type === 'PREPARE_ERROR')).toBe(true);
  });
  it('CLEAR svuota la cache', async () => {
    await t.wait(t.L.install, {});
    await t.wait(t.L.message, { data: { type: 'CLEAR' } });
    expect(await t.caches.keys()).toEqual([]);
    expect(t.posted.some((m) => m.type === 'CLEARED')).toBe(true);
  });
  it('un nuovo worker aspetta il consenso e all’attivazione elimina le vecchie versioni', async () => {
    await t.wait(t.L.install, {});
    expect(t.scope.skipped).toBeUndefined(); // niente skipWaiting automatico
    await t.wait(t.L.message, { data: { type: 'SKIP_WAITING' } });
    expect(t.scope.skipped).toBe(true);
    // versione 2: il nuovo worker vede una cache vecchia
    const n = setup({
      files: { ...FILES, 'index.html': 'v2' },
      manifest: { ...MANIFEST, version: 'v2' },
    });
    await n.caches.open(`${PREFIX}v1`);
    await n.wait(n.L.install, {});
    await n.wait(n.L.activate, {});
    expect(await n.caches.keys()).toEqual([`${PREFIX}v2`]);
    expect(n.scope.claimed).toBe(true);
  });
});
