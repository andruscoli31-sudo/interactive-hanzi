// Corrispondenza tra le righe locali (src/library/*) e le tabelle condivise (docs/schema.md). I nomi dei campi sono
// quelli delle colonne; cambiano solo i tempi (ms ↔ ISO) e i campi locali senza colonna (source_key → metadata).
const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|ref|spm|from)$/i;

/** Stessa regola della funzione feed (supabase/functions/_shared/feed-core.js). */
export function canonicalUrl(input) {
  try {
    const u = new URL(input);
    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
    return u.href;
  } catch {
    return null;
  }
}

export const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());
export const ms = (v) => (v == null ? null : typeof v === 'number' ? v : Date.parse(v));

const REMOTE_TYPES = ['video', 'music', 'news', 'text', 'blog', 'other'];

/** Ordine di sincronizzazione: prima le entità referenziate. */
export const TABLES = [
  'lexical_items',
  'contents',
  'occurrences',
  'saves',
  'collections',
  'collection_contents',
  'collection_lexical_items',
  'drafts',
];
export const JOINS = {
  collection_contents: ['collection_id', 'content_id'],
  collection_lexical_items: ['collection_id', 'lexical_item_id'],
};
export const CONFLICT = {
  lexical_items: 'id',
  contents: 'id',
  occurrences: 'id',
  saves: 'id',
  collections: 'id',
  drafts: 'id',
  collection_contents: 'collection_id,content_id',
  collection_lexical_items: 'collection_id,lexical_item_id',
};

export const joinKey = (table, row) => JOINS[table].map((c) => row[c]).join('|');

const common = (row, userId) => ({
  id: row.id,
  user_id: userId,
  created_at: iso(row.created_at),
  deleted_at: iso(row.deleted_at),
});

/** Campi di collegamento con Hanzi SRS (solo se presenti: non si azzera mai ciò che c'è già nel database). */
function legacy(row, keys) {
  const out = {};
  for (const k of keys) if (row[k]) out[k] = row[k];
  if (row.extra && Object.keys(row.extra).length) out.extra = row.extra;
  return out;
}

/** Riga locale → riga remota (solo le colonne che l'app possiede: le altre non si sovrascrivono mai). */
export function toRemote(table, row, userId) {
  switch (table) {
    case 'lexical_items':
      return {
        ...common(row, userId),
        characters: row.characters,
        pinyin: row.pinyin,
        pinyin_key: row.pinyin_key,
        meaning: row.meaning ?? null,
        notes: row.notes ?? null,
        ...legacy(row, ['legacy_card_id', 'legacy_dict_id']),
      };
    case 'contents': {
      const type = REMOTE_TYPES.includes(row.type) ? row.type : 'other';
      return {
        ...common(row, userId),
        type,
        title: row.title || row.url || 'Senza titolo',
        url: row.url ?? null,
        canonical_url: row.url ? canonicalUrl(row.url) : null,
        metadata: {
          source_key: row.source_key,
          ...(type !== row.type ? { local_type: row.type } : {}),
        },
      };
    }
    case 'occurrences':
      return {
        ...common(row, userId),
        lexical_item_id: row.lexical_item_id,
        content_id: row.content_id,
        segment_ref: row.segment_ref ?? null,
        sentence: row.sentence ?? '',
        timestamp_ms: row.timestamp_ms ?? null,
        context: row.context ?? null,
      };
    case 'saves':
      return {
        ...common(row, userId),
        kind: row.kind,
        lexical_item_id: row.lexical_item_id ?? null,
        occurrence_id: row.occurrence_id ?? null,
        content_id: row.content_id ?? null,
        sentence: row.sentence ?? null,
        note: row.note ?? null,
        timestamp_ms: row.timestamp_ms ?? null,
        segment_ref: row.segment_ref ?? null,
        translation: row.translation ?? null,
      };
    case 'drafts':
      return {
        ...common(row, userId),
        kind: row.kind,
        lexical_item_id: row.lexical_item_id ?? null,
        occurrence_id: row.occurrence_id ?? null,
        content_id: row.content_id ?? null,
        text: row.text ?? null,
        position: row.position ?? 0,
        ...legacy(row, ['legacy_id']),
      };
    case 'collections':
      return {
        ...common(row, userId),
        parent_id: row.parent_id ?? null,
        name: row.name,
        position: row.position ?? 0,
      };
    case 'collection_contents':
    case 'collection_lexical_items':
      return {
        ...Object.fromEntries(JOINS[table].map((c) => [c, row[c]])),
        user_id: userId,
        position: row.position ?? 0,
        added_at: iso(row.added_at),
      };
    default:
      throw new Error(`Tabella sconosciuta: ${table}`);
  }
}

/** Riga remota → riga locale. Le righe nate altrove (Hanzi SRS, altri dispositivi) diventano righe locali complete. */
export function fromRemote(table, r) {
  const base = {
    id: r.id,
    created_at: ms(r.created_at),
    updated_at: ms(r.updated_at),
    version: r.version ?? 1,
    deleted_at: ms(r.deleted_at),
  };
  switch (table) {
    case 'lexical_items':
      return {
        ...base,
        characters: r.characters,
        pinyin: r.pinyin,
        pinyin_key: r.pinyin_key,
        meaning: r.meaning ?? null,
        notes: r.notes ?? null,
        ...(r.legacy_card_id ? { legacy_card_id: r.legacy_card_id } : {}),
        ...(r.legacy_dict_id ? { legacy_dict_id: r.legacy_dict_id } : {}),
        ...(r.extra && Object.keys(r.extra).length ? { extra: r.extra } : {}),
      };
    case 'contents':
      return {
        ...base,
        source_key: r.metadata?.source_key ?? r.id,
        type: r.metadata?.local_type ?? r.type,
        title: r.title,
        url: r.url ?? null,
      };
    case 'occurrences':
      return {
        ...base,
        lexical_item_id: r.lexical_item_id,
        content_id: r.content_id,
        segment_ref: r.segment_ref ?? null,
        sentence: r.sentence ?? '',
        timestamp_ms: r.timestamp_ms ?? null,
        context: r.context ?? null,
      };
    case 'saves':
      return {
        ...base,
        kind: r.kind,
        lexical_item_id: r.lexical_item_id ?? null,
        occurrence_id: r.occurrence_id ?? null,
        content_id: r.content_id ?? null,
        sentence: r.sentence ?? null,
        note: r.note ?? null,
        timestamp_ms: r.timestamp_ms ?? null,
        segment_ref: r.segment_ref ?? null,
        translation: r.translation ?? null,
      };
    case 'drafts':
      return {
        ...base,
        kind: r.kind,
        lexical_item_id: r.lexical_item_id ?? null,
        occurrence_id: r.occurrence_id ?? null,
        content_id: r.content_id ?? null,
        text: r.text ?? null,
        position: r.position ?? 0,
        ...(r.legacy_id ? { legacy_id: r.legacy_id } : {}),
        ...(r.extra && Object.keys(r.extra).length ? { extra: r.extra } : {}),
      };
    case 'collections':
      return { ...base, parent_id: r.parent_id ?? null, name: r.name, position: r.position ?? 0 };
    case 'collection_contents':
    case 'collection_lexical_items':
      return {
        ...Object.fromEntries(JOINS[table].map((c) => [c, r[c]])),
        position: r.position ?? 0,
        added_at: ms(r.added_at),
      };
    default:
      throw new Error(`Tabella sconosciuta: ${table}`);
  }
}
