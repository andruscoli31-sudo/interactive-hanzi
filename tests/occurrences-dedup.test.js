// Regressione: due occorrenze della stessa parola nello stesso punto del video, ma in segmenti diversi
// (segment_ref diverso), sono ammesse in locale. Il database deve ammetterle entrambe: prima l'indice unico
// ignorava segment_ref e l'invio falliva con «duplicate key» (409).
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createDb, as, USER_A } from './helpers/db.js';
import { createRepo, saveWord } from '../src/library/repo.js';
import { createSyncState, syncLibrary } from '../src/sync/engine.js';

let db;
beforeAll(async () => {
  db = await createDb();
});
beforeEach(async () => {
  await db.exec(`truncate public.lexical_items, public.contents, public.occurrences cascade`);
});

const store = () => {
  const d = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};

function remote(userId) {
  return {
    async select(table) {
      return as(db, 'authenticated', userId, async () => {
        const r = await db.query(`select * from public.${table}`);
        return r.rows.map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]),
          ),
        );
      });
    },
    async upsert(table, rows, onConflict) {
      const conflict = onConflict.split(',');
      for (const row of rows) {
        const keys = Object.keys(row);
        const vals = keys.map((k) =>
          row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k],
        );
        const set = keys
          .filter((k) => !conflict.includes(k) && k !== 'user_id' && k !== 'created_at')
          .map((k) => `${k} = excluded.${k}`);
        await as(db, 'authenticated', userId, () =>
          db.query(
            `insert into public.${table} (${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')})
             on conflict (${onConflict}) do update set ${set.length ? set.join(',') : `${conflict[0]} = excluded.${conflict[0]}`}`,
            vals,
          ),
        );
      }
    },
    async remove() {},
  };
}

const video = { id: 'demo', type: 'audio', title: 'Lezione di prova', url: null };
const bank = (over = {}) => ({
  characters: '银行',
  syllables: ['yín', 'háng'],
  meaning: 'banca',
  sentence: '我们去银行，然后去饭店。',
  translation: 'Andiamo in banca.',
  content: video,
  timestamp_ms: 19000,
  segment_ref: 's5',
  ...over,
});

describe('occorrenze: stesso punto, segmenti diversi', () => {
  it('entrambe arrivano nel database senza errori di chiave duplicata', async () => {
    const st = store();
    const repo = createRepo(st);
    const state = createSyncState(st, USER_A);
    saveWord(repo, bank({ segment_ref: 's5' }), Date.now());
    saveWord(repo, bank({ segment_ref: 's6' }), Date.now());
    expect(repo.data.occurrences.length).toBe(2);

    const s = await syncLibrary({ repo, remote: remote(USER_A), state, userId: USER_A });
    expect(s.errors).toEqual([]);
    const n = await db.query(`select count(*)::int c from public.occurrences`);
    expect(n.rows[0].c).toBe(2);
  });
});
