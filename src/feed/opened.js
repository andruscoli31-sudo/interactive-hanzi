// Archivio locale dei contenuti aperti: per ogni contenuto «visto» (chiave di rotation.js `openedKey`) la prima e l'ultima apertura.
// Sta nel dispositivo (`ih.opened`), come il feed: NON è nello schema condiviso con Hanzi SRS e non tocca nessuna tabella.
// È separato dagli elementi del feed apposta: quando la fonte aggiorna un elemento (titolo, estratto, data) lo stato «aperto» resta,
// e vale anche per i contenuti salvati e per lo stesso contenuto arrivato da più fonti. Test: tests/feed-opened.test.js.

export const OPENED_KEY = 'ih.opened';
export const MAX_OPENED = 1000; // oltre, si dimenticano le aperture più vecchie

export function createOpenedStore(storage) {
  let entries = {};
  try {
    const raw = JSON.parse(storage?.getItem(OPENED_KEY) ?? 'null');
    const src = raw?.entries ?? raw;
    for (const [k, v] of Object.entries(src && typeof src === 'object' ? src : {})) {
      const last = Number(v?.last_opened_at);
      if (Number.isFinite(last))
        entries[k] = {
          first_opened_at: Number(v.first_opened_at) || last,
          last_opened_at: last,
          count: Math.max(1, Number(v.count) || 1),
        };
    }
  } catch {
    entries = {}; // JSON corrotto: si riparte da vuoto
  }
  const commit = () => {
    try {
      storage?.setItem(OPENED_KEY, JSON.stringify({ v: 1, entries }));
      return true;
    } catch {
      return false;
    }
  };
  return {
    /** Mappa chiave → { first_opened_at, last_opened_at, count } (non modificarla dall'esterno). */
    all: () => entries,
    get: (key) => entries[key] ?? null,
    /** Segna un contenuto come aperto adesso. */
    mark(key, now = Date.now()) {
      if (!key) return null;
      const cur = entries[key];
      entries[key] = cur
        ? { ...cur, last_opened_at: Math.max(now, cur.last_opened_at), count: cur.count + 1 }
        : { first_opened_at: now, last_opened_at: now, count: 1 };
      const keys = Object.keys(entries);
      if (keys.length > MAX_OPENED) {
        keys
          .sort((a, b) => entries[a].last_opened_at - entries[b].last_opened_at)
          .slice(0, keys.length - MAX_OPENED)
          .forEach((k) => delete entries[k]);
      }
      commit();
      return entries[key] ?? null;
    },
    /** Toglie un contenuto da «visto» (torna tra i mai aperti). */
    forget(key) {
      if (!(key in entries)) return false;
      delete entries[key];
      commit();
      return true;
    },
  };
}
