// Flusso «crea bozza → invia → sincronizza → compare in Hanzi» su Postgres vero (PGlite, schema reale, RLS).
// Le righe lette dal database sono confrontate con tests/fixtures/hanzi-contract.json: lo STESSO file sta nel repository `hanzi`
// (tests/fixtures/ih-contract.json) e lì lo legge ihImport. Se cambia qui, il test fallisce finché non si aggiorna anche lì (docs/hanzi-contract.md).
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createDb, as, USER_A } from './helpers/db.js';
import { createRepo, saveWord } from '../src/library/repo.js';
import { addDraft } from '../src/library/drafts.js';
import { sendDrafts, setField, draftStatus, wordDrafts } from '../src/library/send.js';
import { syncLibrary, createSyncState } from '../src/sync/engine.js';
import { explainSyncError } from '../src/sync/reasons.js';
import { parseDictionary } from '../src/dict/dictionary.js';

const FIXTURE = new URL('./fixtures/hanzi-contract.json', import.meta.url);
const NOW = Date.UTC(2026, 11, 11, 10, 30);
const dict = parseDictionary('银行\tyin2 hang2\tbank\tCL:家[jia1]\tfinancial institution\n');
const content = { id: 'web:x', type: 'news', title: 'Titolo', url: 'https://x.cn/a' };

let db;
beforeAll(async () => {
  db = await createDb();
});
beforeEach(async () => {
  await db.exec(
    `delete from public.drafts; delete from public.lexical_items; delete from public.contents; delete from public.sources;`,
  );
});

const store = () => {
  const d = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const iso = (v) => (v instanceof Date ? v.toISOString() : v);
function remoteFor(userId, { failWith = null } = {}) {
  const run = (fn) => as(db, 'authenticated', userId, fn);
  return {
    select: async (table) =>
      (await run(() => db.query(`select * from public.${table}`))).rows.map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, iso(v)])),
      ),
    async upsert(table, rows, onConflict) {
      if (failWith) throw new Error(failWith);
      const conflict = onConflict.split(',');
      for (const row of rows) {
        const keys = Object.keys(row);
        const vals = keys.map((k) =>
          row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k],
        );
        const set = keys
          .filter((k) => !conflict.includes(k) && k !== 'user_id' && k !== 'created_at')
          .map((k) => `${k} = excluded.${k}`);
        await run(() =>
          db.query(
            `insert into public.${table} (${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')})
             on conflict (${onConflict}) do update set ${set.length ? set.join(',') : `${conflict[0]} = excluded.${conflict[0]}`}`,
            vals,
          ),
        );
      }
    },
    remove: async () => {},
  };
}
function device(opts) {
  const st = store();
  const repo = createRepo(st);
  const state = createSyncState(st, USER_A);
  const remote = remoteFor(USER_A, opts);
  const isSynced = (table, row) => state.data.synced[`${table}:${row.id}`] === row.updated_at;
  return {
    repo,
    state,
    isSynced,
    sync: () => syncLibrary({ repo, remote, state, userId: USER_A }),
    status: (d) => draftStatus(repo, d, isSynced),
  };
}
function draftFor(dev) {
  saveWord(
    dev.repo,
    { characters: '银行', syllables: ['yín', 'háng'], sentence: '我们去银行。', content },
    NOW - 5000,
  );
  const { draft } = addDraft(
    dev.repo,
    { kind: 'word', characters: '银行', syllables: ['yín', 'háng'], content },
    NOW - 3000,
  );
  setField(dev.repo, draft.id, 'it', 'banca', NOW - 2500);
  setField(dev.repo, draft.id, 'tags', 'HSK3, luoghi', NOW - 2400);
  setField(dev.repo, draft.id, 'cat', 'Vocaboli', NOW - 2300);
  return draft;
}

describe('crea bozza → invia → sincronizza → compare in Hanzi', () => {
  it('stati: non inviata → da sincronizzare → sincronizzata; il database ha esattamente i campi del contratto', async () => {
    const dev = device();
    const d = draftFor(dev);
    expect(dev.status(d)).toBe('not_sent');
    // Nessuna riga nel database finché non si sincronizza: l'invio è solo locale.
    expect((await db.query('select count(*)::int c from public.drafts')).rows[0].c).toBe(0);

    sendDrafts(dev.repo, [d.id], dict, NOW);
    expect(dev.status(d)).toBe('to_sync');
    expect((await db.query('select count(*)::int c from public.lexical_items')).rows[0].c).toBe(0);

    const sum = await dev.sync();
    expect(sum.errors).toEqual([]);
    expect(dev.status(d)).toBe('synced');

    // Come le leggerebbe Hanzi (colonne che ihImport usa), con gli id sostituiti da segnaposto.
    const items = (
      await db.query(
        'select id, characters, pinyin, extra, legacy_card_id, legacy_dict_id, created_at from public.lexical_items where deleted_at is null',
      )
    ).rows.map((r) => ({ ...r, created_at: iso(r.created_at) }));
    const drafts = (
      await db.query(
        `select lexical_item_id, kind, created_at, extra from public.drafts where deleted_at is null`,
      )
    ).rows.map((r) => ({ ...r, created_at: iso(r.created_at) }));
    const itemId = items[0].id;
    const contract = {
      lexical_items: items.map((r) =>
        Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'id')),
      ),
      drafts: drafts.map((r) => ({
        ...r,
        lexical_item_id: r.lexical_item_id === itemId ? '<lexical_items[0]>' : r.lexical_item_id,
      })),
    };
    if (process.env.UPDATE_CONTRACT)
      writeFileSync(FIXTURE, `${JSON.stringify(contract, null, 2)}\n`);
    expect(contract).toEqual(JSON.parse(readFileSync(FIXTURE, 'utf8')));
  });

  it('se la sincronizzazione fallisce la bozza resta «da sincronizzare», nulla va perso, il motivo è leggibile', async () => {
    const dev = device({
      failWith: 'new row violates row-level security policy for table "drafts"',
    });
    const d = draftFor(dev);
    sendDrafts(dev.repo, [d.id], dict, NOW);
    const sum = await dev.sync();
    expect(sum.errors.length).toBeGreaterThan(0);
    expect(explainSyncError(sum.errors[0])).toMatch(/accesso all’account non è valido o è scaduto/);
    expect(dev.status(d)).toBe('to_sync');
    expect(wordDrafts(dev.repo)).toHaveLength(1);
    expect(d.extra.sent_at).toBe(NOW);
    expect((await db.query('select count(*)::int c from public.drafts')).rows[0].c).toBe(0);
  });

  it('una modifica dopo la sincronizzazione riporta la bozza a «da sincronizzare»', async () => {
    const dev = device();
    const d = draftFor(dev);
    sendDrafts(dev.repo, [d.id], dict, NOW);
    await dev.sync();
    expect(dev.status(d)).toBe('synced');
    setField(dev.repo, d.id, 'ex', '我们去银行。', NOW + 1000);
    expect(dev.status(d)).toBe('to_sync');
  });
});

describe('motivi leggibili degli errori di sincronizzazione', () => {
  const cases = [
    [
      'drafts: new row violates row-level security policy for table "user_data"',
      /accesso all’account non è valido o è scaduto/,
    ],
    ['lexical_items: HTTP 401 invalid JWT', /accesso all’account è scaduto o la chiave/],
    ['drafts: Failed to fetch', /Non riesco a raggiungere il database/],
    ['drafts: relation "public.drafts" does not exist', /migrazioni/],
    ['qualcosa di strano', /La sincronizzazione non è riuscita \(qualcosa di strano\)/],
  ];
  it.each(cases)('%s', (raw, re) => expect(explainSyncError(raw)).toMatch(re));
  it('nessun errore → nessun testo', () => expect(explainSyncError(null)).toBe(''));
});
