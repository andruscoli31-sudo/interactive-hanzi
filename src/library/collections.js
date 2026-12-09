// Raccolte: cartelle annidabili con contenuti e parole (relazione molti-a-molti, come in docs/schema.md).
// Eliminazione logica (deleted_at); le righe di join si eliminano davvero. Logica pura, testata in tests/collections.test.js.
import { stamp } from './repo.js';

const live = (x) => !x.deleted_at;
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export class LibraryError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const touch = (row, now) => {
  row.updated_at = now;
  row.version += 1;
};

export const getCollection = (repo, id) =>
  repo.data.collections.find((c) => live(c) && c.id === id) ?? null;

/** Figli diretti, in ordine di posizione (parentId null = radice). */
export function childrenOf(repo, parentId = null) {
  return repo.data.collections
    .filter((c) => live(c) && (c.parent_id ?? null) === parentId)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'it'));
}

/** Tutti i discendenti (per evitare cicli e per i conteggi). */
export function descendantsOf(repo, id) {
  const out = [];
  const walk = (pid) => {
    for (const c of childrenOf(repo, pid)) {
      out.push(c);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

/** Percorso dalla radice, es. ['Viaggi', 'Cina']. */
export function pathOf(repo, id) {
  const path = [];
  let c = getCollection(repo, id);
  const seen = new Set();
  while (c && !seen.has(c.id)) {
    seen.add(c.id);
    path.unshift(c.name);
    c = c.parent_id ? getCollection(repo, c.parent_id) : null;
  }
  return path;
}

function checkName(repo, name, parentId, exceptId = null) {
  const clean = String(name ?? '').trim();
  if (!clean) throw new LibraryError('empty-name', 'Scrivi un nome per la raccolta.');
  const dup = repo.data.collections.some(
    (c) =>
      live(c) && c.id !== exceptId && (c.parent_id ?? null) === parentId && same(c.name, clean),
  );
  if (dup)
    throw new LibraryError('duplicate-name', `Esiste già una raccolta chiamata «${clean}» qui.`);
  return clean;
}

export function createCollection(repo, name, parentId = null, now = Date.now()) {
  if (parentId && !getCollection(repo, parentId))
    throw new LibraryError('no-parent', 'La cartella di destinazione non esiste più.');
  const clean = checkName(repo, name, parentId ?? null);
  const position = childrenOf(repo, parentId ?? null).length;
  const c = { ...stamp(now), parent_id: parentId ?? null, name: clean, position };
  repo.data.collections.push(c);
  repo.commit();
  return c;
}

export function renameCollection(repo, id, name, now = Date.now()) {
  const c = getCollection(repo, id);
  if (!c) throw new LibraryError('not-found', 'Raccolta non trovata.');
  c.name = checkName(repo, name, c.parent_id ?? null, id);
  touch(c, now);
  repo.commit();
  return c;
}

/** Sposta una raccolta sotto un'altra (o alla radice con null). Vietati cicli. */
export function moveCollection(repo, id, newParentId, now = Date.now()) {
  const c = getCollection(repo, id);
  if (!c) throw new LibraryError('not-found', 'Raccolta non trovata.');
  const target = newParentId ?? null;
  if (target) {
    if (!getCollection(repo, target))
      throw new LibraryError('no-parent', 'La cartella di destinazione non esiste più.');
    if (target === id || descendantsOf(repo, id).some((d) => d.id === target))
      throw new LibraryError(
        'cycle',
        'Non puoi spostare una cartella dentro se stessa o in una sua sottocartella.',
      );
  }
  if ((c.parent_id ?? null) === target) return c;
  checkName(repo, c.name, target, id);
  c.parent_id = target;
  c.position = childrenOf(repo, target).length;
  touch(c, now);
  repo.commit();
  return c;
}

/** Elimina la raccolta: le sottocartelle passano alla radice, i contenuti/parole restano salvati. */
export function deleteCollection(repo, id, now = Date.now()) {
  const c = getCollection(repo, id);
  if (!c) return false;
  for (const child of childrenOf(repo, id)) {
    child.parent_id = null;
    child.position = childrenOf(repo, null).length;
    touch(child, now);
  }
  c.deleted_at = now;
  touch(c, now);
  const d = repo.data;
  d.collection_contents = d.collection_contents.filter((r) => r.collection_id !== id);
  d.collection_lexical_items = d.collection_lexical_items.filter((r) => r.collection_id !== id);
  repo.commit();
  return true;
}

const TABLES = {
  content: ['collection_contents', 'content_id'],
  word: ['collection_lexical_items', 'lexical_item_id'],
};

/** Aggiunge un contenuto o una parola a una raccolta (idempotente). */
export function addToCollection(repo, collectionId, kind, itemId, now = Date.now()) {
  if (!getCollection(repo, collectionId))
    throw new LibraryError('not-found', 'Raccolta non trovata.');
  const [table, col] = TABLES[kind] ?? [];
  if (!table) throw new LibraryError('bad-kind', 'Tipo non valido.');
  const rows = repo.data[table];
  if (rows.some((r) => r.collection_id === collectionId && r[col] === itemId)) return false;
  rows.push({
    collection_id: collectionId,
    [col]: itemId,
    position: rows.filter((r) => r.collection_id === collectionId).length,
    added_at: now,
  });
  repo.commit();
  return true;
}

export function removeFromCollection(repo, collectionId, kind, itemId) {
  const [table, col] = TABLES[kind];
  const before = repo.data[table].length;
  repo.data[table] = repo.data[table].filter(
    (r) => !(r.collection_id === collectionId && r[col] === itemId),
  );
  repo.commit();
  return repo.data[table].length !== before;
}

/** Sposta un elemento da una raccolta a un'altra (nessun duplicato, nessuna perdita). */
export function moveItem(repo, kind, itemId, fromId, toId, now = Date.now()) {
  if (fromId === toId) return;
  addToCollection(repo, toId, kind, itemId, now);
  removeFromCollection(repo, fromId, kind, itemId);
}

/** Elementi di una raccolta come righe {kind, id, added_at}. */
export function itemsOf(repo, collectionId) {
  const d = repo.data;
  const rows = [
    ...d.collection_contents
      .filter((r) => r.collection_id === collectionId)
      .map((r) => ({
        kind: 'content',
        id: r.content_id,
        added_at: r.added_at,
        position: r.position,
      })),
    ...d.collection_lexical_items
      .filter((r) => r.collection_id === collectionId)
      .map((r) => ({
        kind: 'word',
        id: r.lexical_item_id,
        added_at: r.added_at,
        position: r.position,
      })),
  ];
  return rows.sort((a, b) => a.added_at - b.added_at || a.position - b.position);
}

/** Raccolte che contengono l'elemento (per mostrare dove si trova). */
export function collectionsOf(repo, kind, itemId) {
  const [table, col] = TABLES[kind];
  const ids = new Set(
    repo.data[table].filter((r) => r[col] === itemId).map((r) => r.collection_id),
  );
  return repo.data.collections.filter((c) => live(c) && ids.has(c.id));
}
