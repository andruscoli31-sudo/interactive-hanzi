// Sincronizzazione della libreria con le tabelle condivise (PARTE 10). Ordine: prima si SCARICA (così una parola già
// presente — per esempio importata da Hanzi SRS — si riconosce per chiave naturale e si adotta il suo id, senza doppioni),
// poi si INVIA ciò che è cambiato. Conflitti: l'ultima modifica vince (updated_at), con il registro di quelle scartate.
// Eliminazioni logiche (deleted_at) si propagano; per le tabelle di collegamento si ricorda l'ultimo stato sincronizzato.
// Il motore non conosce la rete: parla con un `remote` (src/sync/rest.js). Test: tests/sync.engine.test.js (anche su Postgres).
import { TABLES, JOINS, CONFLICT, joinKey, toRemote, fromRemote, canonicalUrl } from './mapping.js';

export const SYNC_KEY = 'ih.sync';
const BATCH = 100;
const OVERLAP_MS = 1000; // margine per differenze di orologio; la fusione è idempotente
const MAX_CONFLICT_LOG = 50;

const emptyState = (userId = null) => ({
  userId,
  since: {},
  synced: {},
  joins: {},
  lastAt: null,
  lastError: null,
  conflicts: [],
});

export function createSyncState(storage, userId = null) {
  let data = emptyState(userId);
  try {
    const raw = storage?.getItem(SYNC_KEY);
    if (raw) data = { ...emptyState(userId), ...JSON.parse(raw) };
  } catch {
    data = emptyState(userId);
  }
  // Un altro account su questo dispositivo: nulla risulta già sincronizzato.
  if (userId && data.userId !== userId) data = emptyState(userId);
  return {
    data,
    commit() {
      try {
        storage?.setItem(SYNC_KEY, JSON.stringify(data));
      } catch {
        /* resta in memoria */
      }
    },
  };
}

const live = (r) => !r.deleted_at;

/** Chiave naturale (la stessa degli indici unici del database): due righe con la stessa chiave sono la stessa cosa. */
export function naturalKey(table, r) {
  switch (table) {
    case 'lexical_items':
      return `${r.characters}|${r.pinyin_key}`;
    case 'contents': {
      const c = r.url ? canonicalUrl(r.url) : null;
      if (c) return `u|${c}`;
      const k = r.source_key ?? r.metadata?.source_key;
      return k ? `k|${k}` : null;
    }
    case 'occurrences':
      return `${r.lexical_item_id}|${r.content_id}|${r.segment_ref ?? ''}|${r.timestamp_ms ?? -1}`;
    case 'saves':
      return r.kind === 'word'
        ? `w|${r.lexical_item_id}`
        : `s|${r.content_id}|${r.segment_ref ?? ''}|${r.timestamp_ms ?? -1}|${r.sentence}`;
    case 'collections':
      return `${r.parent_id ?? ''}|${String(r.name).trim().toLowerCase()}`;
    default:
      return null;
  }
}

const REFS = {
  lexical_items: [
    ['occurrences', 'lexical_item_id'],
    ['saves', 'lexical_item_id'],
    ['drafts', 'lexical_item_id'],
    ['collection_lexical_items', 'lexical_item_id'],
  ],
  contents: [
    ['occurrences', 'content_id'],
    ['saves', 'content_id'],
    ['drafts', 'content_id'],
    ['collection_contents', 'content_id'],
  ],
  occurrences: [
    ['saves', 'occurrence_id'],
    ['drafts', 'occurrence_id'],
  ],
  collections: [
    ['collections', 'parent_id'],
    ['collection_contents', 'collection_id'],
    ['collection_lexical_items', 'collection_id'],
  ],
};

/** Cambia l'id di una riga e di tutti i riferimenti. */
export function remapId(repo, state, table, oldId, newId) {
  if (oldId === newId) return;
  for (const row of repo.data[table]) if (row.id === oldId) row.id = newId;
  for (const [t, col] of REFS[table] ?? []) {
    for (const row of repo.data[t]) if (row[col] === oldId) row[col] = newId;
  }
  delete state.data.synced[`${table}:${oldId}`];
}

const depth = (rows, r) => {
  let d = 0;
  const byId = new Map(rows.map((x) => [x.id, x]));
  for (
    let p = r.parent_id && byId.get(r.parent_id);
    p && d < 50;
    p = p.parent_id && byId.get(p.parent_id)
  )
    d += 1;
  return d;
};

function takeRemote(local, remote) {
  for (const [k, v] of Object.entries(remote)) local[k] = v;
}

function pullIdTable(repo, state, table, remoteRows, summary) {
  const rows = repo.data[table];
  const incoming =
    table === 'collections'
      ? [...remoteRows].sort((a, b) => depth(remoteRows, a) - depth(remoteRows, b))
      : remoteRows;
  for (const rr of incoming) {
    const remote = fromRemote(table, rr);
    let local = rows.find((r) => r.id === remote.id);
    if (!local) {
      const key = naturalKey(table, remote);
      local = key
        ? rows.find((r) => live(r) && live(remote) && naturalKey(table, r) === key)
        : null;
      if (local) {
        remapId(repo, state, table, local.id, remote.id);
        summary.remapped += 1;
        local.id = remote.id;
      }
    }
    if (!local) {
      rows.push(remote);
      state.data.synced[`${table}:${remote.id}`] = remote.updated_at;
      summary.pulled += 1;
      continue;
    }
    const mark = state.data.synced[`${table}:${local.id}`];
    const dirty = mark !== local.updated_at;
    if (!dirty || remote.updated_at > local.updated_at) {
      if (dirty) {
        state.data.conflicts.unshift({
          table,
          id: local.id,
          at: Date.now(),
          kept: 'remote',
          lost: structuredClone(local),
        });
        state.data.conflicts.length = Math.min(state.data.conflicts.length, MAX_CONFLICT_LOG);
        summary.conflicts += 1;
      }
      const changed = local.updated_at !== remote.updated_at;
      takeRemote(local, remote);
      state.data.synced[`${table}:${local.id}`] = local.updated_at;
      if (changed) summary.pulled += 1;
    } else {
      summary.kept += 1; // la modifica locale è più recente: partirà con l'invio
    }
  }
}

function pullJoin(repo, state, table, remoteRows, summary) {
  const remoteKeys = new Set(remoteRows.map((r) => joinKey(table, r)));
  const prev = new Set(state.data.joins[table] ?? []);
  const local = repo.data[table];
  const localKeys = new Set(local.map((r) => joinKey(table, r)));
  const [a, b] = JOINS[table];
  const parentOf = (name) =>
    name === 'content_id'
      ? repo.data.contents
      : name === 'lexical_item_id'
        ? repo.data.lexical_items
        : repo.data.collections;
  // Tolto altrove: era sincronizzato e ora manca nel database.
  repo.data[table] = local.filter((r) => {
    const k = joinKey(table, r);
    return !(prev.has(k) && !remoteKeys.has(k));
  });
  for (const rr of remoteRows) {
    const k = joinKey(table, rr);
    if (localKeys.has(k) || prev.has(k)) continue; // già qui, o tolto qui (verrà tolto anche nel database)
    if (!repo.data.collections.some((c) => c.id === rr[a])) continue;
    if (!parentOf(b).some((x) => x.id === rr[b])) continue;
    repo.data[table].push(fromRemote(table, rr));
    summary.pulled += 1;
  }
}

async function pushIdTable(repo, state, remote, userId, table, summary, errors) {
  let dirty = repo.data[table].filter(
    (r) => state.data.synced[`${table}:${r.id}`] !== r.updated_at,
  );
  if (table === 'collections')
    dirty = dirty.sort((a, b) => depth(repo.data.collections, a) - depth(repo.data.collections, b));
  for (let i = 0; i < dirty.length; i += BATCH) {
    const batch = dirty.slice(i, i + BATCH);
    try {
      await remote.upsert(
        table,
        batch.map((r) => toRemote(table, r, userId)),
        CONFLICT[table],
      );
      for (const r of batch) state.data.synced[`${table}:${r.id}`] = r.updated_at;
      summary.pushed += batch.length;
    } catch (e) {
      errors.push(`${table}: ${e.message}`);
    }
  }
}

async function pushJoin(repo, state, remote, userId, table, remoteRows, summary, errors) {
  const remoteKeys = new Set(remoteRows.map((r) => joinKey(table, r)));
  const prev = new Set(state.data.joins[table] ?? []);
  const local = repo.data[table];
  const localKeys = new Set(local.map((r) => joinKey(table, r)));
  try {
    const toDelete = remoteRows.filter((r) => {
      const k = joinKey(table, r);
      return prev.has(k) && !localKeys.has(k);
    });
    for (const r of toDelete)
      await remote.remove(table, Object.fromEntries(JOINS[table].map((c) => [c, r[c]])));
    const toPush = local.filter((r) => !remoteKeys.has(joinKey(table, r)));
    for (let i = 0; i < toPush.length; i += BATCH) {
      const batch = toPush.slice(i, i + BATCH);
      await remote.upsert(
        table,
        batch.map((r) => toRemote(table, r, userId)),
        CONFLICT[table],
      );
      summary.pushed += batch.length;
    }
    state.data.joins[table] = [...localKeys];
  } catch (e) {
    errors.push(`${table}: ${e.message}`);
  }
}

/**
 * Un giro completo: scarica, fonde, invia.
 * @param remote { select(table, sinceMs|null), upsert(table, rows, onConflict), remove(table, match) }
 * @returns {{pulled, pushed, remapped, conflicts, kept, errors:string[]}}
 */
export async function syncLibrary({ repo, remote, state, userId, now = Date.now() }) {
  const summary = { pulled: 0, pushed: 0, remapped: 0, conflicts: 0, kept: 0, errors: [] };
  const fetched = {};
  // 1. Scarico
  for (const table of TABLES) {
    const join = JOINS[table];
    try {
      const since = join ? null : (state.data.since[table] ?? null);
      fetched[table] = await remote.select(table, since == null ? null : since - OVERLAP_MS);
    } catch (e) {
      summary.errors.push(`${table}: ${e.message}`);
      fetched[table] = null;
    }
  }
  if (summary.errors.length) return finish(state, summary, now); // senza lo scarico non si invia: si rischierebbero doppioni
  for (const table of TABLES) {
    if (JOINS[table]) pullJoin(repo, state, table, fetched[table], summary);
    else {
      pullIdTable(repo, state, table, fetched[table], summary);
      const max = Math.max(
        state.data.since[table] ?? 0,
        ...fetched[table].map((r) => Date.parse(r.updated_at) || 0),
      );
      state.data.since[table] = max;
    }
  }
  repo.commit();
  // 2. Invio
  for (const table of TABLES) {
    if (JOINS[table])
      await pushJoin(repo, state, remote, userId, table, fetched[table], summary, summary.errors);
    else await pushIdTable(repo, state, remote, userId, table, summary, summary.errors);
  }
  return finish(state, summary, now);
}

function finish(state, summary, now) {
  state.data.lastAt = summary.errors.length ? state.data.lastAt : now;
  state.data.lastError = summary.errors[0] ?? null;
  state.commit();
  return summary;
}
