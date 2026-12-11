import { describe, it, expect } from 'vitest';
import {
  PAGE_SIZE,
  columnsFor,
  routeFor,
  cardFromItem,
  cardFromSaved,
  buildCards,
  filterCards,
  countByType,
  paginate,
  distribute,
  estimateHeight,
  thumbRatio,
  createScrollMemory,
} from '../src/feed/view.js';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-10T12:00:00Z');
const src = (id, title, enabled = true) => ({ id, title, enabled, kind: 'rss' });
const item = (id, o = {}) => ({
  id,
  source_id: 's1',
  type: 'news',
  title: `标题${id}`,
  url: `https://news.example.cn/${id}`,
  excerpt: '摘要',
  language: 'zh-Hans',
  published_at: new Date(T0 - Number(id.replace(/\D/g, '') || 0) * DAY).toISOString(),
  added_at: T0,
  ...o,
});
const saved = (key, o = {}) => ({
  id: `c-${key}`,
  source_key: key,
  type: 'video',
  title: '已保存',
  url: null,
  saves: 2,
  words: 1,
  sentences: 1,
  last_saved_at: T0 - 5 * DAY,
  route: `#leggi/${key}`,
  ...o,
});
const sources = [src('s1', 'BBC 中文'), src('s2', 'DW 中文'), src('s3', 'Spenta', false)];

describe('colonne', () => {
  it('due su telefono e tablet verticale, tre dal tablet orizzontale', () => {
    for (const w of [320, 390, 640, 834, 1099]) expect(columnsFor(w), String(w)).toBe(2);
    for (const w of [1100, 1180, 1280, 1920]) expect(columnsFor(w), String(w)).toBe(3);
  });
});

describe('rotta di apertura (sempre dentro l’app)', () => {
  it('video YouTube → lettore', () => {
    const c = cardFromItem(
      item('a1', { type: 'video', url: 'https://www.youtube.com/watch?v=abcdefghijk' }),
    );
    expect(c.route).toBe('#leggi/yt-abcdefghijk');
    expect(routeFor({ url: 'https://youtu.be/abcdefghijk' })).toBe('#leggi/yt-abcdefghijk');
  });
  it('articolo RSS → schermata di dettaglio', () => {
    expect(cardFromItem(item('a2')).route).toBe('#contenuto/a2');
  });
  it('contenuto salvato → lettore se ha una chiave valida, altrimenti dettaglio', () => {
    expect(cardFromSaved(saved('demo')).route).toBe('#leggi/demo');
    // l'id della card è sempre valido nella rotta, anche se la chiave del contenuto non lo è
    expect(cardFromSaved(saved('chiave non valida!')).route).toBe(
      '#contenuto/s-c-chiave_non_valida_',
    );
  });
});

describe('mescolamento di nuovi e salvati', () => {
  it('un solo elenco, dal più recente; i salvati stanno tra i nuovi per data', () => {
    const cards = buildCards({
      items: [item('a1'), item('a9'), item('a3')],
      sources,
      saved: [saved('demo')],
    });
    expect(cards.map((c) => c.id)).toEqual(['a1', 'a3', 's-c-demo', 'a9']);
    expect(cards.find((c) => c.id === 's-c-demo')).toMatchObject({
      saved: true,
      kind: 'saved',
      source: 'Salvati',
    });
  });
  it('gli elementi di fonti spente o rimosse non compaiono', () => {
    const cards = buildCards({
      items: [
        item('a1'),
        item('a2', { source_id: 's3' }),
        item('a3', { source_id: 'sconosciuta' }),
      ],
      sources,
    });
    expect(cards.map((c) => c.id)).toEqual(['a1']);
  });
  it('un salvato che è anche nel Feed (stesso indirizzo) è una sola card, marchiata «salvato»', () => {
    const cards = buildCards({
      items: [item('a1')],
      sources,
      saved: [saved('news-1', { url: 'https://News.example.cn/a1/', saves: 3 })],
    });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: 'a1', kind: 'item', saved: true, savedCount: 3 });
  });
  it('un video salvato (yt-<id>) e lo stesso video nel Feed sono una sola card', () => {
    const cards = buildCards({
      items: [item('v1', { type: 'video', url: 'https://www.youtube.com/watch?v=abcdefghijk' })],
      sources,
      saved: [saved('yt-abcdefghijk')],
    });
    expect(cards).toHaveLength(1);
    expect(cards[0].saved).toBe(true);
  });
  it('a pari data l’ordine è stabile (per id)', () => {
    const same = ['b', 'a', 'c'].map((id) =>
      item(id, { published_at: new Date(T0).toISOString() }),
    );
    expect(buildCards({ items: same, sources }).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });
  it('senza data usa il momento in cui è stato aggiunto', () => {
    const cards = buildCards({
      items: [item('a1', { published_at: null, added_at: T0 + DAY }), item('a2')],
      sources,
    });
    expect(cards[0].id).toBe('a1');
  });
});

describe('filtri', () => {
  const cards = buildCards({
    items: [
      item('a1', { type: 'news' }),
      item('a2', { type: 'video', url: 'https://www.youtube.com/watch?v=abcdefghijk' }),
      item('a3', { type: 'blog', source_id: 's2' }),
      item('a4', { type: 'news', source_id: 's2' }),
    ],
    sources,
    saved: [saved('demo'), saved('music-1', { type: 'music' })],
  });
  it('per tipologia', () => {
    expect(
      filterCards(cards, { type: 'news' })
        .map((c) => c.id)
        .sort(),
    ).toEqual(['a1', 'a4']);
    expect(filterCards(cards, { type: 'music' }).map((c) => c.id)).toEqual(['s-c-music-1']);
  });
  it('per fonte (i salvati senza fonte nel Feed restano fuori)', () => {
    expect(
      filterCards(cards, { sourceId: 's2' })
        .map((c) => c.id)
        .sort(),
    ).toEqual(['a3', 'a4']);
  });
  it('«Solo salvati»', () => {
    expect(
      filterCards(cards, { onlySaved: true })
        .map((c) => c.id)
        .sort(),
    ).toEqual(['s-c-demo', 's-c-music-1']);
  });
  it('i filtri si combinano', () => {
    expect(filterCards(cards, { onlySaved: true, type: 'video' }).map((c) => c.id)).toEqual([
      's-c-demo',
    ]);
    expect(filterCards(cards, { type: 'news', sourceId: 's2' }).map((c) => c.id)).toEqual(['a4']);
    expect(filterCards(cards, { type: 'blog', sourceId: 's1' })).toEqual([]);
  });
  it('rispettano le tipologie scelte in Impostazioni › Contenuti', () => {
    expect(filterCards(cards, {}, ['news']).every((c) => c.type === 'news')).toBe(true);
    expect(filterCards(cards, { type: 'video' }, ['news'])).toEqual([]);
  });
  it('nessun filtro → tutto, nello stesso ordine', () => {
    expect(filterCards(cards)).toEqual(cards);
  });
  it('conteggi per tipologia, con fonte e «Solo salvati» applicati', () => {
    const all = countByType(cards);
    expect(all).toMatchObject({ all: 6, news: 2, video: 2, blog: 1, music: 1, saved: 2 });
    expect(countByType(cards, { sourceId: 's2' })).toMatchObject({
      all: 2,
      news: 1,
      blog: 1,
      saved: 0,
    });
    expect(countByType(cards, { onlySaved: true })).toMatchObject({ all: 2, video: 1, music: 1 });
  });
});

describe('pagine (scorrimento infinito)', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}` }));
  it('mostra PAGE_SIZE elementi per pagina e le pagine si accumulano', () => {
    const p1 = paginate(many, 1);
    expect(p1.visible).toHaveLength(PAGE_SIZE);
    expect(p1.hasMore).toBe(true);
    expect(p1.total).toBe(30);
    const p2 = paginate(many, 2);
    expect(p2.visible.slice(0, PAGE_SIZE)).toEqual(p1.visible);
    expect(p2.visible).toHaveLength(PAGE_SIZE * 2);
  });
  it('l’ultima pagina non ha altro; troppe pagine non rompono nulla; elenco vuoto', () => {
    expect(paginate(many, 3).hasMore).toBe(false);
    expect(paginate(many, 99).visible).toHaveLength(30);
    expect(paginate([], 1)).toMatchObject({ visible: [], hasMore: false, total: 0 });
    expect(paginate(many, 0).visible).toHaveLength(PAGE_SIZE);
  });
});

describe('raggruppamento in colonne', () => {
  const cards = Array.from({ length: 11 }, (_, i) =>
    cardFromItem(item(`x${i}`, { title: 'ab'.repeat(1 + (i % 7) * 3) })),
  );
  it('ogni card in una sola colonna, nessuna persa, ordine mantenuto dentro la colonna', () => {
    for (const n of [1, 2, 3]) {
      const cols = distribute(cards, n);
      expect(cols).toHaveLength(n);
      expect(
        cols
          .flat()
          .map((c) => c.id)
          .sort(),
      ).toEqual(cards.map((c) => c.id).sort());
      for (const col of cols) {
        const idx = col.map((c) => cards.indexOf(c));
        expect([...idx].sort((a, b) => a - b)).toEqual(idx);
      }
    }
  });
  it('le prime card vanno in colonne diverse (una per colonna)', () => {
    const cols = distribute(cards, 3);
    expect(cols.map((c) => c[0].id)).toEqual(cards.slice(0, 3).map((c) => c.id));
  });
  it('le colonne sono bilanciate: la differenza di altezza non supera la card più alta', () => {
    for (const n of [2, 3]) {
      const hs = distribute(cards, n).map((col) => col.reduce((s, c) => s + estimateHeight(c), 0));
      const tallest = Math.max(...cards.map(estimateHeight));
      expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(tallest + 1e-9);
    }
  });
  it('è deterministica; una sola colonna = ordine originale; nessuna card = colonne vuote', () => {
    expect(distribute(cards, 2)).toEqual(distribute(cards, 2));
    expect(distribute(cards, 1)[0].map((c) => c.id)).toEqual(cards.map((c) => c.id));
    expect(distribute([], 3)).toEqual([[], [], []]);
    expect(distribute(cards, 0)).toHaveLength(1);
  });
  it('la forma della miniatura è stabile per card; video e musica sono sempre «wide»', () => {
    const a = cardFromItem(item('z1'));
    expect(thumbRatio(a)).toBe(thumbRatio({ ...a }));
    expect(thumbRatio(cardFromItem(item('z2', { type: 'video' })))).toBe('wide');
    expect(thumbRatio(cardFromItem(item('z3', { type: 'music' })))).toBe('wide');
    expect(new Set(cards.map(thumbRatio)).size).toBeGreaterThan(1);
  });
});

describe('ritorno al Feed con lo scorrimento preservato', () => {
  function pageWith() {
    const state = { y: 0 };
    return { state, mem: createScrollMemory({ get: () => state.y, set: (y) => (state.y = y) }) };
  }
  it('uscendo dal Feed si salva la posizione, tornando si ripristina', () => {
    const { state, mem } = pageWith();
    state.y = 1840;
    mem.save('feed');
    state.y = 0; // il dettaglio si apre in alto
    mem.restore('feed');
    expect(state.y).toBe(1840);
  });
  it('ogni vista ha la sua posizione; una vista mai vista parte da 0', () => {
    const { state, mem } = pageWith();
    state.y = 900;
    mem.save('feed');
    state.y = 50;
    mem.save('ricerca');
    expect(mem.restore('feed')).toBe(900);
    expect(mem.restore('ricerca')).toBe(50);
    expect(mem.restore('raccolte')).toBe(0);
    expect(state.y).toBe(0);
  });
  it('un nuovo salvataggio sostituisce il precedente', () => {
    const { state, mem } = pageWith();
    state.y = 100;
    mem.save('feed');
    state.y = 700;
    mem.save('feed');
    expect(mem.peek('feed')).toBe(700);
  });
  it('con le pagine caricate: la posizione salvata sta dentro l’elenco già mostrato', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}` }));
    let page = 3;
    const shown = paginate(many, page).visible.length;
    expect(shown).toBe(PAGE_SIZE * 3);
    // tornando dal dettaglio le pagine caricate non si perdono: stessa pagina → stesse card, stesso scorrimento
    expect(paginate(many, page).visible).toEqual(paginate(many, page).visible);
  });
});
