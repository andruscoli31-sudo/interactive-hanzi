import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createDb, as, USER_A, USER_B } from './helpers/db.js';
import { createRepo, saveWord, saveSentence } from '../src/library/repo.js';
import {
  createCollection,
  addToCollection,
  removeFromCollection,
  renameCollection,
} from '../src/library/collections.js';
import { addDraft, removeDraft } from '../src/library/drafts.js';
import { syncLibrary, createSyncState, naturalKey } from '../src/sync/engine.js';

let db;
beforeAll(async () => {
  db = await createDb();
});
beforeEach(async () => {
  await db.exec(
    `truncate public.lexical_items, public.contents, public.collections, public.sources, public.drafts cascade`,
  );
});

const store = () => {
  const d = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const iso = (v) => (v instanceof Date ? v.toISOString() : v);

/** `remote` su Postgres vero con RLS e indici unici, come farebbe PostgREST con il token dell'utente. */
function pgRemote(userId, hooks = {}) {
  return {
    async select(table, sinceMs) {
      hooks.onSelect?.(table);
      return as(db, 'authenticated', userId, async () => {
        const r =
          sinceMs == null
            ? await db.query(`select * from public.${table}`)
            : await db.query(`select * from public.${table} where updated_at > $1`, [
                new Date(sinceMs).toISOString(),
              ]);
        return r.rows.map((row) =>
          Object.fromEntries(Object.entries(row).map(([k, v]) => [k, iso(v)])),
        );
      });
    },
    async upsert(table, rows, onConflict) {
      hooks.onUpsert?.(table, rows);
      const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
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
      void cols;
    },
    async remove(table, match) {
      const keys = Object.keys(match);
      await as(db, 'authenticated', userId, () =>
        db.query(
          `delete from public.${table} where ${keys.map((k, i) => `${k} = $${i + 1}`).join(' and ')}`,
          keys.map((k) => match[k]),
        ),
      );
    },
  };
}

const device = (userId = USER_A, hooks) => {
  const st = store();
  const repo = createRepo(st);
  const state = createSyncState(st, userId);
  const remote = pgRemote(userId, hooks);
  return { st, repo, state, remote, sync: () => syncLibrary({ repo, remote, state, userId }) };
};

const video = { id: 'demo', type: 'audio', title: 'Lezione di prova', url: null };
const article = {
  id: 'art-1',
  type: 'news',
  title: 'Notizia',
  url: 'https://www.Ex.cn/a/1/?utm_source=x#top',
};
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
const count = async (table, where = 'true') =>
  Number((await db.query(`select count(*) c from public.${table} where ${where}`)).rows[0].c);

describe('una parola salvata compare nel database con il suo contesto', () => {
  it('invia parola, contenuto, occorrenza e salvataggio con tutti i campi', async () => {
    const a = device();
    saveWord(a.repo, bank(), Date.now());
    saveSentence(a.repo, {
      sentence: '你好。',
      translation: 'Ciao.',
      content: article,
      timestamp_ms: 1500,
      segment_ref: 's1',
    });
    const s = await a.sync();
    expect(s.errors).toEqual([]);
    expect(s.pushed).toBeGreaterThanOrEqual(6);
    const w = (await db.query(`select * from lexical_items`)).rows[0];
    expect(w).toMatchObject({
      characters: '银行',
      pinyin: 'yínháng',
      pinyin_key: 'yin2hang2',
      meaning: 'banca',
    });
    const o = (await db.query(`select * from occurrences`)).rows[0];
    expect(o).toMatchObject({
      sentence: '我们去银行，然后去饭店。',
      timestamp_ms: 19000,
      segment_ref: 's5',
      context: 'Andiamo in banca.',
    });
    expect(o.lexical_item_id).toBe(w.id);
    const c = (await db.query(`select * from contents order by title`)).rows;
    expect(c.map((x) => x.type)).toEqual(['other', 'news']); // 'audio' non esiste nello schema: va in other…
    expect(c[0].metadata).toMatchObject({ source_key: 'demo', local_type: 'audio' }); // …e si ricorda
    expect(c[1].canonical_url).toBe('https://www.ex.cn/a/1'); // senza tracking, host minuscolo
    const sv = (await db.query(`select * from saves order by kind`)).rows;
    expect(sv.map((x) => x.kind)).toEqual(['sentence', 'word']);
    expect(sv[0]).toMatchObject({
      sentence: '你好。',
      translation: 'Ciao.',
      timestamp_ms: 1500,
      segment_ref: 's1',
    });
    expect(sv[1].occurrence_id).toBe(o.id);
  });

  it('è idempotente: un secondo giro non invia nulla e non crea doppioni', async () => {
    const a = device();
    saveWord(a.repo, bank());
    await a.sync();
    await a.sync(); // rilegge i timbri messi dal server
    const again = await a.sync();
    expect(again).toMatchObject({ pushed: 0, pulled: 0, remapped: 0, errors: [] });
    expect(await count('lexical_items')).toBe(1);
    expect(await count('occurrences')).toBe(1);
    expect(await count('saves')).toBe(1);
  });

  it('un secondo dispositivo ritrova parola, frase, fonte e momento', async () => {
    const a = device();
    saveWord(a.repo, bank());
    await a.sync();
    const b = device();
    const s = await b.sync();
    expect(s.errors).toEqual([]);
    expect(b.repo.data.lexical_items.map((i) => i.characters)).toEqual(['银行']);
    const occ = b.repo.data.occurrences[0];
    expect(occ).toMatchObject({
      sentence: '我们去银行，然后去饭店。',
      timestamp_ms: 19000,
      segment_ref: 's5',
    });
    const content = b.repo.data.contents[0];
    expect(content).toMatchObject({ source_key: 'demo', type: 'audio', title: 'Lezione di prova' });
    expect(b.repo.data.saves[0]).toMatchObject({ kind: 'word', content_id: content.id });
  });
});

describe('nessun doppione con ciò che esiste già (per esempio importato da Hanzi SRS)', () => {
  it('la stessa parola già nel database: si adotta il suo id e si conserva il legame con Hanzi', async () => {
    await db.query(
      `insert into lexical_items (id, user_id, characters, pinyin, pinyin_key, meaning, legacy_card_id)
       values ('00000000-0000-4000-8000-0000000000c1', $1, '银行', 'yínháng', 'yin2hang2', 'banca (Hanzi)', 'card-77')`,
      [USER_A],
    );
    const a = device();
    const local = saveWord(a.repo, bank({ meaning: 'banca' }));
    const s = await a.sync();
    expect(s.errors).toEqual([]);
    expect(s.remapped).toBe(1);
    expect(a.repo.data.lexical_items).toHaveLength(1);
    expect(a.repo.data.lexical_items[0].id).toBe('00000000-0000-4000-8000-0000000000c1');
    expect(a.repo.data.occurrences[0].lexical_item_id).toBe('00000000-0000-4000-8000-0000000000c1');
    expect(a.repo.data.saves[0].lexical_item_id).toBe('00000000-0000-4000-8000-0000000000c1');
    void local;
    expect(await count('lexical_items')).toBe(1);
    const w = (await db.query(`select * from lexical_items`)).rows[0];
    expect(w.legacy_card_id).toBe('card-77'); // non sovrascritto
    expect(
      (await db.query(`select lexical_item_id from occurrences`)).rows[0].lexical_item_id,
    ).toBe(w.id);
    expect((await db.query(`select lexical_item_id from saves`)).rows[0].lexical_item_id).toBe(
      w.id,
    );
  });
  it('due letture diverse dello stesso carattere restano due parole (行 háng ≠ 行 xíng)', async () => {
    const a = device();
    saveWord(
      a.repo,
      bank({ characters: '行', syllables: ['háng'], sentence: 'a', timestamp_ms: 1 }),
    );
    saveWord(
      a.repo,
      bank({ characters: '行', syllables: ['xíng'], sentence: 'b', timestamp_ms: 2 }),
    );
    expect((await a.sync()).errors).toEqual([]);
    expect(await count('lexical_items')).toBe(2);
  });
  it('lo stesso articolo da due dispositivi: un solo contenuto', async () => {
    const a = device();
    saveWord(a.repo, bank({ content: article }));
    await a.sync();
    const b = device();
    saveWord(
      b.repo,
      bank({
        characters: '饭店',
        syllables: ['fàn', 'diàn'],
        content: { ...article, id: 'altro-id', url: 'https://www.ex.cn/a/1' },
        sentence: 'x',
        timestamp_ms: 7,
      }),
    );
    const s = await b.sync();
    expect(s.errors).toEqual([]);
    expect(await count('contents')).toBe(1);
    expect(b.repo.data.contents).toHaveLength(1);
    expect(await count('occurrences')).toBe(2);
  });
  it('una frase già salvata altrove non si duplica', async () => {
    const a = device();
    const input = { sentence: '你好。', content: video, timestamp_ms: 1, segment_ref: 's1' };
    saveSentence(a.repo, input);
    await a.sync();
    const b = device();
    saveSentence(b.repo, input);
    expect((await b.sync()).errors).toEqual([]);
    expect(await count('saves', `kind='sentence'`)).toBe(1);
    expect(b.repo.data.saves.filter((s) => s.kind === 'sentence')).toHaveLength(1);
  });
});

describe('modifiche ed eliminazioni si propagano', () => {
  it('conflitto: vince l’ultima modifica; quella scartata resta nel registro', async () => {
    const a = device();
    saveWord(a.repo, bank());
    await a.sync();
    const b = device();
    await b.sync();
    // A modifica in locale con un orologio indietro di un minuto; B modifica dopo (ora): B vince.
    const itemA = a.repo.data.lexical_items[0];
    itemA.meaning = 'banca (A)';
    itemA.updated_at = Date.now() - 60_000;
    const itemB = b.repo.data.lexical_items[0];
    itemB.meaning = 'banca (B)';
    itemB.updated_at = Date.now();
    await b.sync();
    expect((await db.query(`select meaning from lexical_items`)).rows[0].meaning).toBe('banca (B)');
    const s = await a.sync();
    expect(s.conflicts).toBe(1);
    expect(a.repo.data.lexical_items[0].meaning).toBe('banca (B)');
    expect(a.state.data.conflicts[0]).toMatchObject({ table: 'lexical_items', kept: 'remote' });
    expect(a.state.data.conflicts[0].lost.meaning).toBe('banca (A)');
  });
  it('una modifica locale più recente di quella remota viene inviata', async () => {
    const a = device();
    saveWord(a.repo, bank());
    await a.sync();
    const it = a.repo.data.lexical_items[0];
    it.meaning = 'istituto di credito';
    it.updated_at = Date.now() + 5000;
    const s = await a.sync();
    expect(s.pushed).toBe(1);
    expect((await db.query(`select meaning from lexical_items`)).rows[0].meaning).toBe(
      'istituto di credito',
    );
  });
  it('un’eliminazione logica si propaga nei due sensi', async () => {
    const a = device();
    const d1 = addDraft(a.repo, { kind: 'note', text: 'da togliere' }).draft;
    addDraft(a.repo, { kind: 'note', text: 'resta' });
    await a.sync();
    const b = device();
    await b.sync();
    expect(b.repo.data.drafts).toHaveLength(2);
    removeDraft(a.repo, d1.id);
    await a.sync();
    expect(await count('drafts', 'deleted_at is not null')).toBe(1);
    await b.sync();
    expect(b.repo.data.drafts.filter((d) => !d.deleted_at).map((d) => d.text)).toEqual(['resta']);
  });
});

describe('raccolte', () => {
  it('cartelle annidate (genitori per primi) e collegamenti, nei due sensi', async () => {
    const a = device();
    const r = saveWord(a.repo, bank());
    const viaggi = createCollection(a.repo, 'Viaggi');
    const cina = createCollection(a.repo, 'Cina', viaggi.id);
    addToCollection(a.repo, cina.id, 'word', r.item.id);
    addToCollection(a.repo, viaggi.id, 'content', r.occurrence.content_id);
    expect((await a.sync()).errors).toEqual([]);
    expect(await count('collections')).toBe(2);
    expect(await count('collection_lexical_items')).toBe(1);
    expect(await count('collection_contents')).toBe(1);
    const b = device();
    await b.sync();
    expect(b.repo.data.collections.map((c) => c.name).sort()).toEqual(['Cina', 'Viaggi']);
    expect(b.repo.data.collection_lexical_items).toHaveLength(1);
    // B toglie la parola dalla cartella e rinomina: A lo vede.
    removeFromCollection(
      b.repo,
      b.repo.data.collections.find((c) => c.name === 'Cina').id,
      'word',
      b.repo.data.lexical_items[0].id,
    );
    const cinaB = b.repo.data.collections.find((c) => c.name === 'Cina');
    renameCollection(b.repo, cinaB.id, 'Cina del Sud', Date.now() + 1000);
    expect((await b.sync()).errors).toEqual([]);
    expect(await count('collection_lexical_items')).toBe(0);
    await a.sync();
    expect(a.repo.data.collection_lexical_items).toHaveLength(0);
    expect(a.repo.data.collections.map((c) => c.name).sort()).toEqual(['Cina del Sud', 'Viaggi']);
  });
  it('la stessa cartella creata su due dispositivi diventa una sola', async () => {
    const a = device();
    createCollection(a.repo, 'Cibo');
    await a.sync();
    const b = device();
    createCollection(b.repo, 'cibo');
    const s = await b.sync();
    expect(s.errors).toEqual([]);
    expect(await count('collections')).toBe(1);
    expect(b.repo.data.collections).toHaveLength(1);
  });
});

describe('robustezza', () => {
  it('se lo scarico fallisce non si invia nulla e l’errore resta; al giro dopo riparte', async () => {
    let fail = true;
    const a = device(USER_A, {
      onSelect: () => {
        if (fail) throw new Error('rete assente');
      },
    });
    saveWord(a.repo, bank());
    const s1 = await a.sync();
    expect(s1.errors[0]).toMatch(/rete assente/);
    expect(s1.pushed).toBe(0);
    expect(await count('lexical_items')).toBe(0);
    expect(a.state.data.lastError).toMatch(/rete assente/);
    fail = false;
    const s2 = await a.sync();
    expect(s2.errors).toEqual([]);
    expect(a.state.data.lastError).toBeNull();
    expect(a.state.data.lastAt).toBeGreaterThan(0);
    expect(await count('lexical_items')).toBe(1);
  });
  it('un errore di invio lascia le righe da rimandare', async () => {
    let fail = true;
    const a = device(USER_A, {
      onUpsert: (t) => {
        if (fail && t === 'saves') throw new Error('timeout');
      },
    });
    saveWord(a.repo, bank());
    const s1 = await a.sync();
    expect(s1.errors.join()).toMatch(/saves: timeout/);
    expect(await count('saves')).toBe(0);
    fail = false;
    expect((await a.sync()).errors).toEqual([]);
    expect(await count('saves')).toBe(1);
  });
  it('un altro account sullo stesso dispositivo riparte da zero e ognuno vede solo i propri dati (RLS)', async () => {
    const a = device(USER_A);
    saveWord(a.repo, bank());
    await a.sync();
    const b = device(USER_B);
    await b.sync();
    expect(b.repo.data.lexical_items).toHaveLength(0);
    const st = a.st;
    const other = createSyncState(st, USER_B);
    expect(other.data.synced).toEqual({});
    expect(other.data.userId).toBe(USER_B);
  });
  it('le chiavi naturali coincidono con gli indici unici del database', () => {
    expect(naturalKey('lexical_items', { characters: '行', pinyin_key: 'hang2' })).toBe('行|hang2');
    expect(naturalKey('contents', { url: 'https://A.cn/x/?utm_medium=a#f' })).toBe(
      'u|https://a.cn/x',
    );
    expect(naturalKey('contents', { url: null })).toBeNull();
    expect(naturalKey('collections', { parent_id: null, name: ' Cibo ' })).toBe('|cibo');
  });
  it('un grande archivio si invia a blocchi senza errori', async () => {
    const a = device();
    for (let i = 0; i < 120; i++) addDraft(a.repo, { kind: 'note', text: `nota ${i}` });
    const s = await a.sync();
    expect(s.errors).toEqual([]);
    expect(s.pushed).toBe(120);
    expect(await count('drafts')).toBe(120);
  });
});
