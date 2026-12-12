// Backup e importazione in JSON di tutti i dati dell'app che stanno nel dispositivo.
// Formato: { app, format, exported_at, data:{ library, settings, reader, pinyin, feed } }.
// Importazione "sostituisci" (ripristino) o "unisci" (per id: vince l'ultima modifica). Test: tests/backup.test.js.
import { LIBRARY_KEY } from '../library/repo.js';
import { SETTINGS_KEY, normalizeSettings } from './settings.js';
import { READER_KEY, normalizePrefs } from '../media/modes.js';
import { PINYIN_KEY } from '../state.js';
import { FEED_KEY } from '../feed/store.js';
import { OPENED_KEY } from '../feed/opened.js';

export const BACKUP_APP = 'interactive-hanzi';
export const BACKUP_FORMAT = 1;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

const LIB_TABLES = [
  'contents',
  'lexical_items',
  'occurrences',
  'saves',
  'collections',
  'collection_contents',
  'collection_lexical_items',
  'drafts',
];
const JOIN_KEYS = {
  collection_contents: (r) => `${r.collection_id}|${r.content_id}`,
  collection_lexical_items: (r) => `${r.collection_id}|${r.lexical_item_id}`,
};

const readJson = (storage, key) => {
  try {
    const v = storage.getItem(key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
};

/** Oggetto del backup (nessun segreto: le chiavi non stanno mai nel dispositivo). */
export function createBackup(storage, now = Date.now()) {
  const feed = readJson(storage, FEED_KEY);
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exported_at: new Date(now).toISOString(),
    data: {
      library: readJson(storage, LIBRARY_KEY),
      settings: readJson(storage, SETTINGS_KEY),
      reader: readJson(storage, READER_KEY),
      pinyin: storage.getItem(PINYIN_KEY),
      // Del feed si salvano fonti ed elementi (solo titolo, link ed estratto).
      feed: feed ? { sources: feed.sources ?? [], items: feed.items ?? [] } : null,
      // Contenuti già aperti (rotazione del Feed): solo chiave e date, nessun titolo.
      opened: readJson(storage, OPENED_KEY),
    },
  };
}

export const backupFileName = (now = Date.now()) =>
  `interactive-hanzi-backup-${new Date(now).toISOString().slice(0, 10)}.json`;

const isArr = Array.isArray;
const isObj = (v) => v && typeof v === 'object' && !isArr(v);

/** Valida un testo JSON. @returns {{ok:true, backup}|{ok:false, error}} con messaggi in italiano. */
export function parseBackup(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'Il file è vuoto.' };
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: 'Il file è troppo grande.' };
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Il file non è un JSON valido.' };
  }
  if (!isObj(b) || b.app !== BACKUP_APP)
    return { ok: false, error: 'Questo file non è un backup di Interactive Hanzi.' };
  if (b.format !== BACKUP_FORMAT)
    return { ok: false, error: `Formato ${b.format} non supportato da questa versione.` };
  if (!isObj(b.data)) return { ok: false, error: 'Il backup non contiene dati.' };
  const lib = b.data.library;
  if (lib != null) {
    if (!isObj(lib)) return { ok: false, error: 'Dati della libreria non validi.' };
    for (const t of LIB_TABLES) {
      if (lib[t] != null && !isArr(lib[t]))
        return { ok: false, error: `Dati non validi nella sezione «${t}».` };
    }
  }
  const feed = b.data.feed;
  if (feed != null && !(isObj(feed) && (feed.sources ?? []).every?.(isObj) !== false))
    return { ok: false, error: 'Dati del feed non validi.' };
  return { ok: true, backup: b };
}

const newer = (a, b) =>
  (a.updated_at ?? 0) > (b.updated_at ?? 0) ||
  ((a.updated_at ?? 0) === (b.updated_at ?? 0) && (a.version ?? 0) > (b.version ?? 0));

/** Unione per id: vince la riga modificata più di recente; le eliminazioni logiche si conservano. */
function mergeRows(local = [], incoming = [], keyOf = (r) => r.id) {
  const map = new Map(local.map((r) => [keyOf(r), r]));
  let added = 0;
  for (const r of incoming) {
    const k = keyOf(r);
    const cur = map.get(k);
    if (!cur) {
      map.set(k, r);
      added += 1;
    } else if (r.updated_at != null && newer(r, cur)) map.set(k, r);
  }
  return { rows: [...map.values()], added };
}

/**
 * Applica un backup validato.
 * @param mode 'replace' sostituisce i dati del dispositivo; 'merge' li unisce a quelli esistenti.
 * @returns {{counts:{saves, drafts, collections, sources}}}
 */
export function applyBackup(storage, backup, mode = 'replace') {
  const d = backup.data;
  const put = (key, value) => {
    if (value == null) return;
    storage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  };
  if (mode === 'replace') {
    for (const k of [LIBRARY_KEY, SETTINGS_KEY, READER_KEY, PINYIN_KEY, FEED_KEY, OPENED_KEY])
      storage.removeItem(k);
    if (d.library) {
      const lib = {};
      for (const t of LIB_TABLES) lib[t] = d.library[t] ?? [];
      put(LIBRARY_KEY, lib);
    }
    if (d.settings) {
      const s = d.settings.settings ?? d.settings;
      put(SETTINGS_KEY, { settings: normalizeSettings(s), updated_at: Date.now() });
    }
    if (d.reader) put(READER_KEY, normalizePrefs(d.reader));
    if (d.pinyin === 'on' || d.pinyin === 'off') put(PINYIN_KEY, d.pinyin);
    if (d.feed) put(FEED_KEY, { sources: d.feed.sources ?? [], items: d.feed.items ?? [] });
    if (isObj(d.opened?.entries)) put(OPENED_KEY, { v: 1, entries: d.opened.entries });
  } else {
    const lib = readJson(storage, LIBRARY_KEY) ?? {};
    const merged = {};
    for (const t of LIB_TABLES)
      merged[t] = mergeRows(lib[t], d.library?.[t] ?? [], JOIN_KEYS[t]).rows;
    if (d.library) put(LIBRARY_KEY, merged);
    if (d.feed) {
      const feed = readJson(storage, FEED_KEY) ?? { sources: [], items: [] };
      const sources = mergeRows(feed.sources, d.feed.sources ?? [], (s) => s.id).rows;
      const items = mergeRows(
        feed.items,
        d.feed.items ?? [],
        (i) => i.canonical_url || i.url || i.id,
      ).rows;
      put(FEED_KEY, { ...feed, sources, items });
    }
    if (isObj(d.opened?.entries)) {
      // Aperture: per ogni contenuto vale l'ultima apertura più recente.
      const cur = readJson(storage, OPENED_KEY)?.entries ?? {};
      const entries = { ...cur };
      for (const [k, v] of Object.entries(d.opened.entries))
        if (!entries[k] || (v?.last_opened_at ?? 0) > (entries[k].last_opened_at ?? 0))
          entries[k] = v;
      put(OPENED_KEY, { v: 1, entries });
    }
    // Impostazioni e preferenze del dispositivo restano quelle locali.
  }
  const lib = readJson(storage, LIBRARY_KEY) ?? {};
  const live = (rows = []) => rows.filter((r) => !r.deleted_at).length;
  return {
    counts: {
      saves: live(lib.saves),
      drafts: live(lib.drafts),
      collections: live(lib.collections),
      sources: (readJson(storage, FEED_KEY)?.sources ?? []).length,
    },
  };
}
