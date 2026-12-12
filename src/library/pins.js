// Pin: salvare un contenuto del Feed in una cartella. Un pin è un COLLEGAMENTO: una riga di `collection_contents`
// (collection_id + content_id) verso una riga di `contents`. Nessuna entità nuova, nessuna copia del contenuto:
// `contents` ha solo ciò che serve a ritrovarlo (chiave, tipologia, titolo, indirizzo), come per le bozze e i salvataggi.
// Un contenuto può stare in più cartelle; nella stessa cartella una sola volta. Logica pura: tests/pins.test.js.
import { ensureContent } from './repo.js';
import {
  LibraryError,
  addToCollection,
  childrenOf,
  createCollection,
  getCollection,
  pathOf,
  removeFromCollection,
} from './collections.js';
import { videoIdFromUrl, contentIdFor } from '../youtube/content.js';

const live = (x) => !x.deleted_at;
const normUrl = (u) =>
  String(u ?? '')
    .replace(/#.*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();

/**
 * Chiave stabile con cui il contenuto sta in `contents.source_key` (la stessa usata da lettore, salvataggi e bozze,
 * così un contenuto già salvato non si duplica): video YouTube → `yt-<id>`; salvato con chiave → quella; altrimenti `web:<indirizzo>`.
 */
export function pinKeyOf(card) {
  const vid = videoIdFromUrl(card?.url);
  if (vid) return contentIdFor(vid);
  if (card?.readerKey) return card.readerKey;
  if (card?.url) return `web:${card.url}`;
  return `feed:${card?.id ?? ''}`;
}

/** Dati minimi di una card per creare (se manca) la riga `contents`. */
export const contentInfoOf = (card) => ({
  id: pinKeyOf(card),
  type: card.type ?? 'other',
  title: card.title ?? '',
  url: card.url ?? null,
});

/** Riga `contents` già esistente: per chiave, altrimenti per indirizzo (lo stesso contenuto con chiavi diverse non si duplica). */
export function findContent(repo, info) {
  const rows = repo.data.contents.filter(live);
  return (
    rows.find((c) => c.source_key === info.id) ??
    (info.url ? rows.find((c) => c.url && normUrl(c.url) === normUrl(info.url)) : null) ??
    null
  );
}

/** Numero di pin di una cartella (solo contenuti che esistono ancora). */
export function pinCount(repo, collectionId) {
  const ids = new Set(repo.data.contents.filter(live).map((c) => c.id));
  return repo.data.collection_contents.filter(
    (r) => r.collection_id === collectionId && ids.has(r.content_id),
  ).length;
}

/** Pin di una cartella nell'ordine scelto (posizione, poi data). @returns {{content, position, added_at}[]} */
export function pinsOf(repo, collectionId) {
  const byId = new Map(repo.data.contents.filter(live).map((c) => [c.id, c]));
  return repo.data.collection_contents
    .filter((r) => r.collection_id === collectionId && byId.has(r.content_id))
    .map((r) => ({ content: byId.get(r.content_id), position: r.position, added_at: r.added_at }))
    .sort((a, b) => a.position - b.position || a.added_at - b.added_at);
}

/** Cartelle (vive) in cui sta il contenuto della card. */
export function foldersHolding(repo, info) {
  const c = findContent(repo, info);
  if (!c) return [];
  const ids = new Set(
    repo.data.collection_contents.filter((r) => r.content_id === c.id).map((r) => r.collection_id),
  );
  return repo.data.collections.filter((f) => live(f) && ids.has(f.id));
}

/**
 * Elenco PIATTO per il foglio: tutte le cartelle, nell'ordine dell'albero, con percorso («Viaggi › Cina»),
 * conteggio dei pin e `has` (il contenuto è già lì).
 */
export function foldersForSheet(repo, info) {
  const holding = new Set(foldersHolding(repo, info).map((f) => f.id));
  const out = [];
  const walk = (pid, depth) => {
    for (const f of childrenOf(repo, pid)) {
      out.push({
        id: f.id,
        name: f.name,
        path: pathOf(repo, f.id).join(' › '),
        depth,
        pins: pinCount(repo, f.id),
        has: holding.has(f.id),
      });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Fissa il contenuto in una cartella. Già presente → 'duplicate' (nessuna riga in più). */
export function pinToFolder(repo, folderId, info, now = Date.now()) {
  if (!getCollection(repo, folderId))
    throw new LibraryError('not-found', 'La cartella non esiste più.');
  const content = findContent(repo, info) ?? ensureContent(repo, info, now);
  const added = addToCollection(repo, folderId, 'content', content.id, now);
  if (!added) repo.commit(); // ensureContent non salva da solo
  return { status: added ? 'added' : 'duplicate', content };
}

/**
 * Crea la cartella E fissa il contenuto in un passo solo. Il nome si controlla PRIMA (vuoto, doppio): se non va bene
 * non cambia nulla (nemmeno la riga `contents`).
 */
export function createFolderWithPin(repo, name, info, parentId = null, now = Date.now()) {
  const folder = createCollection(repo, name, parentId, now); // lancia se il nome non è valido
  const { content } = pinToFolder(repo, folder.id, info, now);
  return { folder, content, status: 'added' };
}

export function unpin(repo, folderId, contentId) {
  return removeFromCollection(repo, folderId, 'content', contentId);
}

const touch = (row, now) => {
  row.updated_at = now;
  row.version += 1;
};

/** Sposta un pin di una posizione ('up' = prima, 'down' = dopo) nella sua cartella. @returns {boolean} se si è mosso */
export function movePin(repo, folderId, contentId, dir) {
  const rows = pinsOf(repo, folderId).map((p) => p.content.id);
  const i = rows.indexOf(contentId);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= rows.length) return false;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  rows.forEach((id, pos) => {
    const r = repo.data.collection_contents.find(
      (x) => x.collection_id === folderId && x.content_id === id,
    );
    if (r) r.position = pos;
  });
  repo.commit();
  return true;
}

/** Sposta una cartella di una posizione tra le sorelle (stesso livello). @returns {boolean} se si è mossa */
export function moveFolder(repo, folderId, dir, now = Date.now()) {
  const f = getCollection(repo, folderId);
  if (!f) return false;
  const sibs = childrenOf(repo, f.parent_id ?? null);
  const i = sibs.findIndex((s) => s.id === folderId);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= sibs.length) return false;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  sibs.forEach((s, pos) => {
    if (s.position !== pos) {
      s.position = pos;
      touch(s, now);
    }
  });
  repo.commit();
  return true;
}

/**
 * Copertina di una cartella: l'immagine del PRIMO pin (nell'ordine scelto) che ne ha una (`imageOf(content)` → url o null).
 * Senza immagini: `url` null e `type` = tipologia del primo pin (segnaposto colorato come le card); cartella vuota: `type` null.
 */
export function coverOf(repo, folderId, imageOf = () => null) {
  const pins = pinsOf(repo, folderId);
  for (const p of pins) {
    const url = imageOf(p.content);
    if (url) return { url, type: p.content.type ?? 'other' };
  }
  return { url: null, type: pins[0] ? (pins[0].content.type ?? 'other') : null };
}
