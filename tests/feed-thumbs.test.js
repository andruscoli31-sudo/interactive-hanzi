import { describe, it, expect } from 'vitest';
import {
  youtubeThumb,
  knownThumb,
  needsImage,
  createThumbLoader,
  THUMB_CACHE_KEY,
  THUMB_CACHE_MAX,
  THUMB_TTL_MS,
  THUMB_NONE_TTL_MS,
} from '../src/feed/thumbs.js';
import { cardFromItem } from '../src/feed/view.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};
const A = 'https://news.example.cn/a/1';

describe('immagine già nota', () => {
  it('video YouTube: copertina dall’ID, in tutte le forme di indirizzo', () => {
    expect(youtubeThumb('abcdefghijk')).toBe('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
    expect(knownThumb({ url: 'https://www.youtube.com/watch?v=abcdefghijk' })).toBe(
      youtubeThumb('abcdefghijk'),
    );
    expect(knownThumb({ url: 'https://youtu.be/abcdefghijk' })).toBe(youtubeThumb('abcdefghijk'));
  });
  it('articolo con immagine nel feed: quella; senza: null (segnaposto)', () => {
    expect(knownThumb({ url: A, media: { image: 'https://cdn.example.cn/x.jpg' } })).toBe(
      'https://cdn.example.cn/x.jpg',
    );
    expect(
      knownThumb({ url: A, media: { url: 'https://c/a.mp3', type: 'audio/mpeg' } }),
    ).toBeNull();
    expect(knownThumb({ url: A })).toBeNull();
  });
  it('la card prende l’immagine nota; il segnaposto resta se non c’è', () => {
    const base = { id: 'i', source_id: 's', type: 'news', title: 'T', url: A };
    expect(cardFromItem({ ...base, media: { image: 'https://cdn.example.cn/x.jpg' } }).thumb).toBe(
      'https://cdn.example.cn/x.jpg',
    );
    expect(cardFromItem(base).thumb).toBeNull();
    expect(
      cardFromItem({ ...base, type: 'video', url: 'https://www.youtube.com/watch?v=abcdefghijk' })
        .thumb,
    ).toBe(youtubeThumb('abcdefghijk'));
  });
  it('serve l’immagine della pagina solo se manca e c’è un indirizzo web', () => {
    expect(needsImage({ thumb: null, url: A })).toBe(true);
    expect(needsImage({ thumb: 'x', url: A })).toBe(false);
    expect(needsImage({ thumb: null, url: null })).toBe(false);
    expect(needsImage({ thumb: null, url: 'javascript:1' })).toBe(false);
  });
});

describe('caricatore delle immagini della pagina', () => {
  const mkApi = (page) => ({
    configured: true,
    calls: [],
    page(u) {
      this.calls.push(u);
      return page(u);
    },
  });
  it('chiede la pagina, restituisce l’immagine e la ricorda: la seconda volta non c’è rete', async () => {
    const api = mkApi(async () => ({ page: { image: 'https://cdn.example.cn/p.jpg' } }));
    const storage = memory();
    const l = createThumbLoader({ api, storage });
    expect(await l.load(A)).toBe('https://cdn.example.cn/p.jpg');
    expect(await l.load(A)).toBe('https://cdn.example.cn/p.jpg');
    expect(api.calls.length).toBe(1);
    expect(l.peek(A)).toBe('https://cdn.example.cn/p.jpg');
    const l2 = createThumbLoader({ api, storage });
    expect(l2.peek(A)).toBe('https://cdn.example.cn/p.jpg');
  });
  it('pagina senza immagine: null ricordato (segnaposto), senza richieste ripetute', async () => {
    const api = mkApi(async () => ({ page: { image: null } }));
    const l = createThumbLoader({ api, storage: memory() });
    expect(await l.load(A)).toBeNull();
    expect(await l.load(A)).toBeNull();
    expect(api.calls.length).toBe(1);
    expect(l.peek(A)).toBeNull();
  });
  it('indirizzo non http(s) restituito dalla funzione: scartato', async () => {
    const api = mkApi(async () => ({ page: { image: 'javascript:alert(1)' } }));
    expect(await createThumbLoader({ api }).load(A)).toBeNull();
  });
  it('errore di rete: null, nessuna cache, e non si riprova subito', async () => {
    let t = 0;
    const api = mkApi(async () => {
      throw new Error('offline');
    });
    const storage = memory();
    const l = createThumbLoader({ api, storage, now: () => t });
    expect(await l.load(A)).toBeNull();
    expect(storage.getItem(THUMB_CACHE_KEY)).toBeNull();
    expect(await l.load(A)).toBeNull();
    expect(api.calls.length).toBe(1);
    t = 700_000;
    await l.load(A);
    expect(api.calls.length).toBe(2);
  });
  it('API non configurata: nessuna richiesta', async () => {
    const api = {
      configured: false,
      page: () => {
        throw new Error('no');
      },
    };
    expect(await createThumbLoader({ api }).load(A)).toBeNull();
  });
  it('al massimo 3 richieste insieme; la stessa pagina chiesta due volte parte una volta sola', async () => {
    let active = 0;
    let peak = 0;
    const release = [];
    const api = mkApi(
      () =>
        new Promise((resolve) => {
          active++;
          peak = Math.max(peak, active);
          release.push(() => {
            active--;
            resolve({ page: { image: 'https://cdn.example.cn/i.jpg' } });
          });
        }),
    );
    const l = createThumbLoader({ api });
    const urls = Array.from({ length: 7 }, (_, i) => `https://s.example.cn/${i}`);
    const all = Promise.all([...urls, urls[0]].map((u) => l.load(u)));
    await Promise.resolve();
    expect(active).toBe(3);
    while (release.length) {
      release.shift()();
      await new Promise((r) => setTimeout(r, 0));
    }
    await all;
    expect(peak).toBe(3);
    expect(api.calls.length).toBe(7);
  });
  it('la cache scade (7 giorni; 1 giorno se senza immagine) e ha un massimo di voci', async () => {
    let t = 0;
    let n = 0;
    const api = mkApi(async () => ({
      page: { image: n++ === 0 ? 'https://cdn.example.cn/a.jpg' : null },
    }));
    const l = createThumbLoader({ api, storage: memory(), now: () => t });
    await l.load(A);
    await l.load('https://s.example.cn/vuota');
    t = THUMB_NONE_TTL_MS + 1;
    expect(l.peek(A)).toBe('https://cdn.example.cn/a.jpg');
    expect(l.peek('https://s.example.cn/vuota')).toBeUndefined();
    t = THUMB_TTL_MS + 1;
    expect(l.peek(A)).toBeUndefined();
    const storage = memory();
    const api2 = mkApi(async () => ({ page: { image: 'https://cdn.example.cn/z.jpg' } }));
    t = 1000;
    const big = createThumbLoader({ api: api2, storage, now: () => t++, concurrency: 50 });
    await Promise.all(
      Array.from({ length: THUMB_CACHE_MAX + 20 }, (_, i) =>
        big.load(`https://s.example.cn/p${i}`),
      ),
    );
    expect(Object.keys(JSON.parse(storage.getItem(THUMB_CACHE_KEY))).length).toBe(THUMB_CACHE_MAX);
  });
});
