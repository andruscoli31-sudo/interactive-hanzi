import { describe, it, expect } from 'vitest';
import {
  DAY_MS,
  DEFAULT_COOLDOWN_DAYS,
  COOLDOWN_CHOICES,
  openedKey,
  inCooldown,
  rotateCards,
} from '../src/feed/rotation.js';
import { buildCards } from '../src/feed/view.js';
import { createOpenedStore, OPENED_KEY, MAX_OPENED } from '../src/feed/opened.js';
import { createFeedStore, mergeItems } from '../src/feed/store.js';
import { createBackup, applyBackup, parseBackup } from '../src/settings/backup.js';

// Date simulate: nessun orologio reale.
const NOW = Date.parse('2026-12-20T12:00:00Z');
const ago = (days) => NOW - days * DAY_MS;
const card = (id, o = {}) => ({
  id,
  url: `https://news.example.cn/${id}`,
  readerKey: null,
  date: ago(Number(id.replace(/\D/g, '')) || 0),
  ...o,
});
const open = (c, days) => ({ [openedKey(c)]: { last_opened_at: ago(days) } });
const ids = (list) => list.map((c) => c.id);

describe('chiave di un contenuto', () => {
  it('video YouTube: la stessa chiave da URL diversi e dalla chiave del lettore', () => {
    const a = openedKey({ url: 'https://www.youtube.com/watch?v=abcdefghijk' });
    expect(a).toBe('yt:abcdefghijk');
    expect(openedKey({ url: 'https://youtu.be/abcdefghijk' })).toBe(a);
    expect(openedKey({ url: null, readerKey: 'yt-abcdefghijk' })).toBe(a);
  });
  it('indirizzo normalizzato: senza #, barra finale e maiuscole', () => {
    expect(openedKey({ url: 'https://A.cn/x/#top' })).toBe(openedKey({ url: 'https://a.cn/x' }));
  });
  it('salvato senza indirizzo: chiave del lettore; in ultimo l’id', () => {
    expect(openedKey({ readerKey: 'demo', id: 's-demo' })).toBe('k:demo');
    expect(openedKey({ id: 'x1' })).toBe('id:x1');
  });
});

describe('raffreddamento', () => {
  it('il valore predefinito è 14 giorni e fa parte delle scelte', () => {
    expect(DEFAULT_COOLDOWN_DAYS).toBe(14);
    expect(COOLDOWN_CHOICES).toContain(14);
  });
  it('dentro il periodo sì, a scadenza esatta no', () => {
    const e = { last_opened_at: ago(14) + 1 };
    expect(inCooldown(e, NOW, 14)).toBe(true);
    expect(inCooldown({ last_opened_at: ago(14) }, NOW, 14)).toBe(false);
    expect(inCooldown(null, NOW, 14)).toBe(false);
  });
});

describe('rotazione del Feed', () => {
  it('contenuti nuovi: tutti nel Feed, dal più recente; Recenti vuoto', () => {
    const cards = [card('a3'), card('a1'), card('a2')];
    const { main, recent } = rotateCards(cards, {}, { now: NOW });
    expect(ids(main)).toEqual(['a1', 'a2', 'a3']);
    expect(recent).toEqual([]);
  });

  it('un contenuto aperto esce dal Feed ed entra in Recenti', () => {
    const cards = [card('a1'), card('a2'), card('a3')];
    const { main, recent } = rotateCards(cards, open(cards[1], 1), { now: NOW });
    expect(ids(main)).toEqual(['a1', 'a3']);
    expect(ids(recent)).toEqual(['a2']);
    expect(recent[0].openedAt).toBe(ago(1));
    expect(recent[0].resurfaced).toBe(false);
  });

  it('Recenti: ultima apertura per prima, anche se pubblicati prima', () => {
    const cards = [card('a1'), card('a2'), card('a3')];
    const opened = { ...open(cards[0], 5), ...open(cards[2], 1), ...open(cards[1], 3) };
    expect(ids(rotateCards(cards, opened, { now: NOW }).recent)).toEqual(['a3', 'a2', 'a1']);
  });

  it('dentro il raffreddamento (13 giorni su 14) non ricompare; scaduto (15) torna IN CODA', () => {
    const cards = [card('a1'), card('a2'), card('a3')];
    let r = rotateCards(cards, open(cards[0], 13), { now: NOW, cooldownDays: 14 });
    expect(ids(r.main)).toEqual(['a2', 'a3']);
    r = rotateCards(cards, open(cards[0], 15), { now: NOW, cooldownDays: 14 });
    // a1 è il più recente per data di pubblicazione, ma dopo i mai aperti
    expect(ids(r.main)).toEqual(['a2', 'a3', 'a1']);
    expect(r.main.at(-1).resurfaced).toBe(true);
    expect(ids(r.recent)).toEqual(['a1']); // la cronologia resta in Recenti
  });

  it('quelli tornati in coda: l’apertura più lontana nel tempo per prima', () => {
    const cards = [card('a1'), card('a2'), card('a3'), card('a4')];
    const opened = { ...open(cards[0], 20), ...open(cards[1], 40), ...open(cards[2], 30) };
    expect(ids(rotateCards(cards, opened, { now: NOW }).main)).toEqual(['a4', 'a2', 'a3', 'a1']);
  });

  it('il periodo si legge dalle impostazioni: 3 giorni liberano prima di 30', () => {
    const cards = [card('a1'), card('a2')];
    const opened = open(cards[0], 10);
    expect(ids(rotateCards(cards, opened, { now: NOW, cooldownDays: 3 }).main)).toEqual([
      'a2',
      'a1',
    ]);
    expect(ids(rotateCards(cards, opened, { now: NOW, cooldownDays: 30 }).main)).toEqual(['a2']);
  });

  it('la data viene dal chiamante: stessi dati, ora diversa → esito diverso', () => {
    const cards = [card('a1'), card('a2')];
    const opened = open(cards[0], 1);
    expect(ids(rotateCards(cards, opened, { now: NOW }).main)).toEqual(['a2']);
    expect(ids(rotateCards(cards, opened, { now: NOW + 14 * DAY_MS }).main)).toEqual(['a2', 'a1']);
    expect(() => rotateCards(cards, opened, {})).toThrow(/now/);
  });

  it('duplicati tra fonti: aprire una copia toglie dal Feed tutte le copie; in Recenti ne resta una', () => {
    const a = card('a1', { url: 'https://news.example.cn/x', sourceId: 's1' });
    const b = card('b1', { url: 'https://news.example.cn/x/', sourceId: 's2', date: ago(2) });
    const c = card('c1');
    // nessuna apertura: il Feed mostra come prima una card per fonte
    expect(ids(rotateCards([a, b, c], {}, { now: NOW }).main)).toEqual(['a1', 'c1', 'b1']);
    const r = rotateCards([a, b, c], open(b, 1), { now: NOW }); // aperta dalla fonte 2
    expect(ids(r.main)).toEqual(['c1']);
    expect(ids(r.recent)).toEqual(['a1']); // una sola, la più recente per pubblicazione
  });

  it('duplicati scaduti dal raffreddamento: tornano in coda come nel Feed di prima', () => {
    const a = card('a1', { url: 'https://news.example.cn/x' });
    const b = card('b1', { url: 'https://news.example.cn/x', date: ago(2) });
    const r = rotateCards([a, b, card('c1')], open(a, 20), { now: NOW });
    expect(ids(r.main)).toEqual(['c1', 'a1', 'b1']);
    expect(r.recent).toHaveLength(1);
  });

  it('duplicati: lo stesso video da due indirizzi', () => {
    const a = card('a1', { url: 'https://www.youtube.com/watch?v=abcdefghijk' });
    const b = card('b1', { url: 'https://youtu.be/abcdefghijk', date: ago(5) });
    const r = rotateCards([a, b], open(a, 1), { now: NOW });
    expect(r.main).toEqual([]);
    expect(ids(r.recent)).toEqual(['a1']);
  });

  it('un salvato senza indirizzo si ruota con la chiave del lettore', () => {
    const s = card('s-demo', { url: null, readerKey: 'demo' });
    expect(ids(rotateCards([s], open(s, 2), { now: NOW }).main)).toEqual([]);
  });

  it('non modifica le card in ingresso e funziona con elenchi vuoti', () => {
    const cards = [card('a1')];
    const copy = JSON.stringify(cards);
    rotateCards(cards, open(cards[0], 1), { now: NOW });
    expect(JSON.stringify(cards)).toBe(copy);
    expect(rotateCards([], {}, { now: NOW })).toEqual({ main: [], recent: [] });
  });

  it('con buildCards: i salvati uniti agli elementi del Feed seguono lo stato dell’elemento', () => {
    const items = [
      {
        id: 'i1',
        source_id: 's1',
        type: 'news',
        title: 't',
        url: 'https://news.example.cn/a',
        published_at: new Date(ago(1)).toISOString(),
        added_at: ago(1),
      },
    ];
    const sources = [{ id: 's1', title: 'BBC', enabled: true, kind: 'rss' }];
    const cards = buildCards({ items, sources, saved: [] });
    const r = rotateCards(cards, open(cards[0], 0), { now: NOW });
    expect(r.main).toEqual([]);
    expect(r.recent[0].source).toBe('BBC');
  });
});

describe('archivio delle aperture', () => {
  const mem = () => {
    const m = new Map();
    return {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => m.set(k, v),
      m,
    };
  };

  it('prima e ultima apertura, conteggio; resta dopo un ricaricamento', () => {
    const st = mem();
    const a = createOpenedStore(st);
    a.mark('u:x', 1000);
    a.mark('u:x', 5000);
    expect(a.get('u:x')).toEqual({ first_opened_at: 1000, last_opened_at: 5000, count: 2 });
    expect(createOpenedStore(st).get('u:x').last_opened_at).toBe(5000);
  });

  it('JSON corrotto o righe non valide: si riparte da vuoto, senza errori', () => {
    const st = mem();
    st.setItem(OPENED_KEY, '{rotto');
    expect(createOpenedStore(st).all()).toEqual({});
    st.setItem(
      OPENED_KEY,
      JSON.stringify({ entries: { a: { last_opened_at: 'x' }, b: { last_opened_at: 7 } } }),
    );
    expect(Object.keys(createOpenedStore(st).all())).toEqual(['b']);
  });

  it('forget riporta il contenuto tra i mai aperti', () => {
    const a = createOpenedStore(mem());
    a.mark('u:x', 1);
    expect(a.forget('u:x')).toBe(true);
    expect(a.get('u:x')).toBe(null);
    expect(a.forget('u:x')).toBe(false);
  });

  it('limite: si dimenticano le aperture più vecchie', () => {
    const a = createOpenedStore(mem());
    for (let i = 0; i < MAX_OPENED + 5; i++) a.mark(`u:${i}`, 1000 + i);
    expect(Object.keys(a.all())).toHaveLength(MAX_OPENED);
    expect(a.get('u:0')).toBe(null);
    expect(a.get(`u:${MAX_OPENED + 4}`)).not.toBe(null);
  });

  it('senza storage (negato) lavora in memoria', () => {
    const a = createOpenedStore(null);
    a.mark('u:x', 1);
    expect(a.get('u:x').count).toBe(1);
  });

  it('un elemento aggiornato dalla fonte resta aperto (lo stato non sta negli elementi)', () => {
    const feed = createFeedStore(mem());
    const src = { id: 's1', title: 'F', enabled: true, kind: 'rss', metadata: {} };
    feed.data.sources.push(src);
    const raw = {
      type: 'news',
      title: 'Vecchio',
      url: 'https://news.example.cn/a',
      canonical_url: 'https://news.example.cn/a',
      published_at: new Date(ago(3)).toISOString(),
    };
    mergeItems(feed, 's1', [raw], ago(3));
    const opened = createOpenedStore(mem());
    const key = openedKey(buildCards({ items: feed.data.items, sources: [src] })[0]);
    opened.mark(key, ago(1));
    mergeItems(feed, 's1', [{ ...raw, title: 'Nuovo titolo', excerpt: 'nuovo' }], NOW);
    const cards = buildCards({ items: feed.data.items, sources: [src] });
    expect(cards[0].title).toBe('Nuovo titolo');
    const r = rotateCards(cards, opened.all(), { now: NOW });
    expect(r.main).toEqual([]);
    expect(ids(r.recent)).toEqual([cards[0].id]);
  });

  it('non tocca le tabelle condivise: nessun riferimento a Supabase né alla libreria', async () => {
    const fs = await import('node:fs');
    for (const f of ['src/feed/rotation.js', 'src/feed/opened.js']) {
      const code = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/supabase|library\/repo|sync\/|user_data|fetch\(/i);
    }
  });
});

describe('backup delle aperture', () => {
  const mem = () => {
    const m = new Map();
    return {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
    };
  };

  it('esporta, valida e ripristina; unendo vince l’ultima apertura', () => {
    const a = mem();
    const oa = createOpenedStore(a);
    oa.mark('u:x', 1000);
    oa.mark('u:y', 9000);
    const parsed = parseBackup(JSON.stringify(createBackup(a, 5000)));
    expect(parsed.ok).toBe(true);
    expect(Object.keys(parsed.backup.data.opened.entries).sort()).toEqual(['u:x', 'u:y']);

    const b = mem();
    applyBackup(b, parsed.backup, 'replace');
    expect(createOpenedStore(b).get('u:y').last_opened_at).toBe(9000);

    const c = mem();
    createOpenedStore(c).mark('u:x', 4000); // più recente di quella nel backup
    createOpenedStore(c).mark('u:z', 2000);
    applyBackup(c, parsed.backup, 'merge');
    const merged = createOpenedStore(c);
    expect(merged.get('u:x').last_opened_at).toBe(4000);
    expect(merged.get('u:y').last_opened_at).toBe(9000);
    expect(merged.get('u:z').last_opened_at).toBe(2000);
  });

  it('un backup vecchio, senza aperture, si ripristina senza errori', () => {
    const st = mem();
    createOpenedStore(st).mark('u:x', 1);
    const old = { app: 'interactive-hanzi', format: 1, data: { feed: null } };
    expect(() => applyBackup(st, old, 'merge')).not.toThrow();
    expect(createOpenedStore(st).get('u:x')).not.toBe(null);
  });
});
