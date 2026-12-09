// Fonti e feed nel dispositivo (stessi nomi di colonna di `sources` e `contents`, docs/schema.md: la sincronizzazione
// con Supabase della PARTE 10 sarà una copia 1:1). Logica pura, testata in tests/feed-store.test.js.
// Si conservano SOLO titolo, link ed estratto: mai il testo completo di un articolo.

export const FEED_KEY = 'ih.feed';
export const TYPES = ['video', 'music', 'news', 'text', 'blog', 'other'];
export const TYPE_LABELS = {
  video: 'Video',
  music: 'Musica',
  news: 'Notizie',
  text: 'Testi',
  blog: 'Blog',
  other: 'Altro',
};
export const CACHE_TTL_MS = 15 * 60 * 1000; // un feed aggiornato da meno di 15 minuti non si richiede di nuovo
export const MAX_ITEMS = 300;

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function createFeedStore(storage) {
  let data = { sources: [], items: [] };
  try {
    const raw = storage?.getItem(FEED_KEY);
    if (raw) data = { ...data, ...JSON.parse(raw) };
  } catch {
    data = { sources: [], items: [] }; // JSON corrotto: si riparte da vuoto
  }
  return {
    data,
    commit() {
      try {
        storage?.setItem(FEED_KEY, JSON.stringify(data));
        return true;
      } catch {
        return false;
      }
    },
  };
}

const stamp = (now) => ({
  id: newId(),
  created_at: now,
  updated_at: now,
  version: 1,
  deleted_at: null,
});

export const sourceOf = (store, id) => store.data.sources.find((s) => s.id === id) ?? null;

/** Aggiunge una fonte RSS. Stesso indirizzo due volte → 'duplicate'. */
export function addSource(
  store,
  { kind = 'rss', title, url, category = 'other', metadata = {} },
  now = Date.now(),
) {
  const key = url ? url.replace(/\/+$/, '').toLowerCase() : null;
  const dup =
    key && store.data.sources.find((s) => s.url && s.url.replace(/\/+$/, '').toLowerCase() === key);
  if (dup) return { status: 'duplicate', source: dup };
  const source = {
    ...stamp(now),
    kind,
    title: title?.trim() || url || 'Fonte',
    url: url ?? null,
    category: TYPES.includes(category) ? category : 'other',
    enabled: true,
    last_fetched_at: null,
    metadata,
  };
  store.data.sources.push(source);
  store.commit();
  return { status: 'added', source };
}

export function removeSource(store, id) {
  store.data.sources = store.data.sources.filter((s) => s.id !== id);
  store.data.items = store.data.items.filter((i) => i.source_id !== id);
  store.commit();
}

export function setSourceEnabled(store, id, enabled) {
  const s = sourceOf(store, id);
  if (s) {
    s.enabled = Boolean(enabled);
    s.updated_at = Date.now();
    s.version += 1;
    store.commit();
  }
}

const itemKey = (i) => i.canonical_url ?? i.guid ?? i.url;

function trim(store) {
  const { items } = store.data;
  if (items.length <= MAX_ITEMS) return;
  const when = (i) => Date.parse(i.published_at ?? '') || i.added_at || 0;
  items.sort((a, b) => when(b) - when(a));
  items.length = MAX_ITEMS;
}

/** Unisce gli elementi di un feed (già normalizzati dalla funzione). Un elemento già presente si aggiorna, non si duplica. */
export function mergeItems(store, sourceId, incoming, now = Date.now()) {
  const source = sourceOf(store, sourceId);
  let added = 0;
  let updated = 0;
  for (const raw of incoming) {
    const key = itemKey(raw);
    if (!key) continue;
    const existing = store.data.items.find((i) => i.source_id === sourceId && itemKey(i) === key);
    const fields = {
      type: TYPES.includes(raw.type) ? raw.type : 'other',
      title: raw.title,
      url: raw.url,
      canonical_url: raw.canonical_url ?? null,
      guid: raw.guid ?? null,
      excerpt: raw.excerpt ?? '',
      language: raw.language ?? 'zh-Hans',
      published_at: raw.published_at ?? null,
      media: raw.media ?? null,
      metadata: { author: raw.author ?? null },
    };
    if (existing) {
      Object.assign(existing, fields, { updated_at: now, version: existing.version + 1 });
      updated++;
    } else {
      store.data.items.push({ ...stamp(now), source_id: sourceId, added_at: now, ...fields });
      added++;
    }
  }
  if (source) {
    source.last_fetched_at = now;
    source.metadata = { ...source.metadata, error: null };
  }
  trim(store);
  store.commit();
  return { added, updated };
}

/** Link manuale: titolo, indirizzo ed estratto (anche scritti a mano). Già presente → 'duplicate'. */
export function addManualItem(
  store,
  { title, url, canonical_url, excerpt = '', type = 'other', language, published_at },
  now = Date.now(),
) {
  const key = canonical_url ?? url;
  const dup = store.data.items.find((i) => itemKey(i) === key);
  if (dup) return { status: 'duplicate', item: dup };
  let source = store.data.sources.find((s) => s.kind === 'manual');
  if (!source)
    source = addSource(
      store,
      { kind: 'manual', title: 'Link aggiunti a mano', url: null, category: 'other' },
      now,
    ).source;
  const item = {
    ...stamp(now),
    source_id: source.id,
    added_at: now,
    type: TYPES.includes(type) ? type : 'other',
    title: title.trim() || url,
    url,
    canonical_url: canonical_url ?? null,
    guid: null,
    excerpt,
    language: language ?? 'zh-Hans',
    published_at: published_at ?? null,
    media: null,
    metadata: {},
  };
  store.data.items.push(item);
  store.commit();
  return { status: 'added', item };
}

/** Elementi da mostrare: solo fonti attive; filtri per tipologia e fonte; più recenti per primi. */
export function viewItems(store, { type = null, sourceId = null } = {}) {
  const enabled = new Set(store.data.sources.filter((s) => s.enabled).map((s) => s.id));
  const when = (i) => Date.parse(i.published_at ?? '') || i.added_at || 0;
  return store.data.items
    .filter(
      (i) =>
        enabled.has(i.source_id) &&
        (!type || i.type === type) &&
        (!store.visibleTypes || store.visibleTypes.includes(i.type)) &&
        (!sourceId || i.source_id === sourceId),
    )
    .sort((a, b) => when(b) - when(a));
}

/** Conteggio per tipologia con il filtro fonte applicato (per i contatori dei filtri). */
export function countsByType(store, { sourceId = null } = {}) {
  const all = viewItems(store, { sourceId });
  const counts = { all: all.length };
  for (const t of TYPES) counts[t] = all.filter((i) => i.type === t).length;
  return counts;
}

export const isFresh = (source, now = Date.now(), ttl = CACHE_TTL_MS) =>
  Boolean(source.last_fetched_at) && now - source.last_fetched_at < ttl;

/**
 * Aggiorna una fonte RSS rispettando la cache. Se la richiesta fallisce restano gli elementi già scaricati
 * e l'errore si annota sulla fonte.
 * @returns {{status:'cached'|'updated'|'error'|'skipped', added?:number, error?:string}}
 */
export async function refreshSource(store, source, { api, now = Date.now(), force = false }) {
  if (source.kind !== 'rss' || !source.enabled) return { status: 'skipped' };
  if (!force && isFresh(source, now)) return { status: 'cached' };
  try {
    const { items } = await api.feed(source.url, source.category);
    const { added } = mergeItems(store, source.id, items, now);
    return { status: 'updated', added };
  } catch (e) {
    source.metadata = { ...source.metadata, error: e.message };
    store.commit();
    return { status: 'error', error: e.message };
  }
}

/** Aggiorna tutte le fonti RSS (al massimo 3 richieste insieme). */
export async function refreshAll(store, opts) {
  const sources = store.data.sources.filter((s) => s.kind === 'rss');
  const results = new Map();
  for (let i = 0; i < sources.length; i += 3) {
    await Promise.all(
      sources
        .slice(i, i + 3)
        .map(async (s) => results.set(s.id, await refreshSource(store, s, opts))),
    );
  }
  return results;
}
