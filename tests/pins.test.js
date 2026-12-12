import { describe, it, expect } from 'vitest';
import { createRepo } from '../src/library/repo.js';
import {
  createCollection,
  deleteCollection,
  renameCollection,
  LibraryError,
} from '../src/library/collections.js';
import {
  pinKeyOf,
  contentInfoOf,
  findContent,
  pinCount,
  pinsOf,
  foldersForSheet,
  foldersHolding,
  pinToFolder,
  createFolderWithPin,
  unpin,
  movePin,
  moveFolder,
  coverOf,
} from '../src/library/pins.js';

const mem = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const card = (n, o = {}) => ({
  id: `it${n}`,
  type: 'news',
  title: `标题${n}`,
  url: `https://site.example/${n}`,
  readerKey: null,
  ...o,
});
const names = (repo) => foldersForSheet(repo, contentInfoOf(card(0))).map((f) => f.name);

describe('chiave del contenuto', () => {
  it('video YouTube → yt-<id> (come il lettore); salvato → la sua chiave; altrimenti web:<indirizzo>', () => {
    expect(pinKeyOf(card(1, { url: 'https://youtu.be/abcdefghijk' }))).toBe('yt-abcdefghijk');
    expect(pinKeyOf(card(1, { url: null, readerKey: 'demo' }))).toBe('demo');
    expect(pinKeyOf(card(1))).toBe('web:https://site.example/1');
  });
});

describe('creazione con pin contestuale', () => {
  it('crea cartella e pin in un solo passo, senza copiare il contenuto', () => {
    const repo = createRepo(mem());
    const r = createFolderWithPin(repo, ' Viaggi ', contentInfoOf(card(1)));
    expect(r.folder.name).toBe('Viaggi');
    expect(repo.data.collections).toHaveLength(1);
    expect(repo.data.collection_contents).toHaveLength(1);
    expect(repo.data.contents).toHaveLength(1);
    // la riga contents ha solo i dati per ritrovarlo, nessun testo o immagine
    expect(Object.keys(repo.data.contents[0]).sort()).toEqual(
      [
        'id',
        'created_at',
        'updated_at',
        'version',
        'deleted_at',
        'source_key',
        'type',
        'title',
        'url',
      ].sort(),
    );
    expect(pinCount(repo, r.folder.id)).toBe(1);
  });

  it('nome vuoto o doppio: errore e NESSUNA modifica (nemmeno la riga contents)', () => {
    const repo = createRepo(mem());
    createCollection(repo, 'Viaggi');
    const before = JSON.stringify(repo.data);
    for (const bad of ['', '   ', 'viaggi']) {
      expect(() => createFolderWithPin(repo, bad, contentInfoOf(card(1)))).toThrow(LibraryError);
    }
    expect(JSON.stringify(repo.data)).toBe(before);
  });

  it('nessun limite al numero di cartelle', () => {
    const repo = createRepo(mem());
    for (let i = 0; i < 120; i++) createFolderWithPin(repo, `C${i}`, contentInfoOf(card(i)));
    expect(repo.data.collections).toHaveLength(120);
  });
});

describe('dedup e più cartelle', () => {
  it('lo stesso contenuto nella stessa cartella non si aggiunge due volte', () => {
    const repo = createRepo(mem());
    const f = createCollection(repo, 'A');
    expect(pinToFolder(repo, f.id, contentInfoOf(card(1))).status).toBe('added');
    expect(pinToFolder(repo, f.id, contentInfoOf(card(1))).status).toBe('duplicate');
    expect(repo.data.collection_contents).toHaveLength(1);
    expect(repo.data.contents).toHaveLength(1);
  });

  it('un contenuto può stare in più cartelle (una sola riga contents)', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'A');
    const b = createCollection(repo, 'B');
    pinToFolder(repo, a.id, contentInfoOf(card(1)));
    pinToFolder(repo, b.id, contentInfoOf(card(1)));
    expect(repo.data.contents).toHaveLength(1);
    expect(
      foldersHolding(repo, contentInfoOf(card(1)))
        .map((f) => f.name)
        .sort(),
    ).toEqual(['A', 'B']);
  });

  it('lo stesso contenuto con chiavi diverse ma stesso indirizzo non si duplica', () => {
    const repo = createRepo(mem());
    const f = createCollection(repo, 'A');
    pinToFolder(repo, f.id, {
      id: 'demo-esterno',
      type: 'video',
      title: 'x',
      url: 'https://example.org/v',
    });
    const r = pinToFolder(repo, f.id, contentInfoOf(card(9, { url: 'https://EXAMPLE.org/v/' })));
    expect(r.status).toBe('duplicate');
    expect(repo.data.contents).toHaveLength(1);
  });

  it('un contenuto già salvato (stessa chiave) riusa la sua riga', () => {
    const repo = createRepo(mem());
    const f = createCollection(repo, 'A');
    const info = contentInfoOf(card(1));
    pinToFolder(repo, f.id, info);
    expect(findContent(repo, info).id).toBe(repo.data.contents[0].id);
  });

  it('cartella inesistente: errore chiaro', () => {
    const repo = createRepo(mem());
    expect(() => pinToFolder(repo, 'nope', contentInfoOf(card(1)))).toThrow(/non esiste/);
  });
});

describe('elenco del foglio', () => {
  it('piatto, con percorso, conteggio dei pin e «già presente»', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'Viaggi');
    const sub = createCollection(repo, 'Cina', a.id);
    createCollection(repo, 'Cucina');
    pinToFolder(repo, a.id, contentInfoOf(card(1)));
    pinToFolder(repo, sub.id, contentInfoOf(card(2)));
    pinToFolder(repo, sub.id, contentInfoOf(card(3)));
    const rows = foldersForSheet(repo, contentInfoOf(card(2)));
    expect(rows.map((r) => [r.path, r.pins, r.has])).toEqual([
      ['Viaggi', 1, false],
      ['Viaggi › Cina', 2, true],
      ['Cucina', 0, false],
    ]);
  });
});

describe('eliminazione di una cartella', () => {
  it('non tocca i contenuti: restano in contents e nelle altre cartelle', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'A');
    const b = createCollection(repo, 'B');
    pinToFolder(repo, a.id, contentInfoOf(card(1)));
    pinToFolder(repo, b.id, contentInfoOf(card(1)));
    pinToFolder(repo, a.id, contentInfoOf(card(2)));
    const contentsBefore = JSON.stringify(repo.data.contents);
    expect(deleteCollection(repo, a.id)).toBe(true);
    expect(JSON.stringify(repo.data.contents)).toBe(contentsBefore);
    expect(repo.data.collection_contents.filter((r) => r.collection_id === a.id)).toHaveLength(0);
    expect(pinCount(repo, b.id)).toBe(1); // il pin nell'altra cartella resta
    expect(names(repo)).toEqual(['B']);
  });

  it('rimuovere un pin non elimina il contenuto', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'A');
    const { content } = pinToFolder(repo, a.id, contentInfoOf(card(1)));
    expect(unpin(repo, a.id, content.id)).toBe(true);
    expect(pinCount(repo, a.id)).toBe(0);
    expect(repo.data.contents).toHaveLength(1);
  });
});

describe('riordino con pulsanti', () => {
  it('pin: su e giù, non oltre i bordi', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'A');
    const ids = [1, 2, 3].map((n) => pinToFolder(repo, a.id, contentInfoOf(card(n))).content.id);
    const order = () => pinsOf(repo, a.id).map((p) => p.content.id);
    expect(order()).toEqual(ids);
    expect(movePin(repo, a.id, ids[0], 'up')).toBe(false);
    expect(movePin(repo, a.id, ids[2], 'up')).toBe(true);
    expect(order()).toEqual([ids[0], ids[2], ids[1]]);
    expect(movePin(repo, a.id, ids[1], 'down')).toBe(false);
    expect(movePin(repo, a.id, ids[0], 'down')).toBe(true);
    expect(order()).toEqual([ids[2], ids[0], ids[1]]);
  });

  it('cartelle: su e giù tra le sorelle, l’ordine resta dopo il ricaricamento', () => {
    const st = mem();
    const repo = createRepo(st);
    const [a, b, c] = ['A', 'B', 'C'].map((n) => createCollection(repo, n));
    const order = (r) => foldersForSheet(r, contentInfoOf(card(0))).map((f) => f.name);
    expect(moveFolder(repo, a.id, 'up')).toBe(false);
    expect(moveFolder(repo, c.id, 'up')).toBe(true);
    expect(order(repo)).toEqual(['A', 'C', 'B']);
    expect(moveFolder(repo, a.id, 'down')).toBe(true);
    expect(order(createRepo(st))).toEqual(['C', 'A', 'B']);
    expect(moveFolder(repo, b.id, 'down')).toBe(false);
  });

  it('rinominare non cambia i pin', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'A');
    pinToFolder(repo, a.id, contentInfoOf(card(1)));
    renameCollection(repo, a.id, 'Nuova');
    expect(pinCount(repo, a.id)).toBe(1);
  });
});

describe('copertina', () => {
  const img = { 'web:https://site.example/2': 'https://img.example/2.jpg' };
  const imageOf = (c) => img[c.source_key] ?? null;

  it('prima immagine disponibile nell’ordine dei pin', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'A');
    pinToFolder(repo, a.id, contentInfoOf(card(1)));
    pinToFolder(repo, a.id, contentInfoOf(card(2, { type: 'video' })));
    expect(coverOf(repo, a.id, imageOf)).toEqual({
      url: 'https://img.example/2.jpg',
      type: 'video',
    });
  });

  it('nessuna immagine: segnaposto con la tipologia del primo pin; cartella vuota: nessuna tipologia', () => {
    const repo = createRepo(mem());
    const a = createCollection(repo, 'A');
    const e = createCollection(repo, 'Vuota');
    pinToFolder(repo, a.id, contentInfoOf(card(1, { type: 'blog' })));
    expect(coverOf(repo, a.id, () => null)).toEqual({ url: null, type: 'blog' });
    expect(coverOf(repo, e.id, () => null)).toEqual({ url: null, type: null });
  });
});
