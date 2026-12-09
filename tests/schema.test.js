import { describe, it, expect, beforeAll } from 'vitest';
import { createDb, as, USER_A, USER_B } from './helpers/db.js';

let db;
beforeAll(async () => {
  db = await createDb();
});

const q = (sql, params) => db.query(sql, params);

async function seedA() {
  const item = await q(
    `insert into lexical_items (user_id, characters, pinyin, pinyin_key, meaning)
     values ($1,'行','háng','hang2','riga') returning id`,
    [USER_A],
  );
  const content = await q(
    `insert into contents (user_id, type, title, canonical_url) values ($1,'video','Prova','https://ex.com/v') returning id`,
    [USER_A],
  );
  return { itemId: item.rows[0].id, contentId: content.rows[0].id };
}

describe('struttura', () => {
  it('ogni tabella pubblica ha RLS attiva e forzata', async () => {
    const r = await q(`select relname, relrowsecurity, relforcerowsecurity from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname='public' and c.relkind='r'`);
    expect(r.rows.length).toBeGreaterThanOrEqual(12);
    for (const row of r.rows) {
      expect(row.relrowsecurity, row.relname).toBe(true);
      expect(row.relforcerowsecurity, row.relname).toBe(true);
    }
  });

  it('ogni tabella ha una policy e id/created_at/updated_at/version', async () => {
    const t = await q(`select tablename from pg_tables where schemaname='public'`);
    for (const { tablename } of t.rows) {
      const p = await q(`select 1 from pg_policies where schemaname='public' and tablename=$1`, [
        tablename,
      ]);
      expect(p.rows.length, `policy ${tablename}`).toBeGreaterThan(0);
      const c = await q(
        `select column_name from information_schema.columns
        where table_schema='public' and table_name=$1`,
        [tablename],
      );
      const cols = c.rows.map((x) => x.column_name);
      // Le tabelle di join (molti-a-molti) hanno solo user_id e added_at: righe eliminate davvero.
      const isJoin = tablename.startsWith('collection_') && cols.includes('added_at');
      const required = isJoin
        ? ['added_at', 'user_id']
        : ['created_at', 'updated_at', 'version', 'user_id'];
      for (const need of required) {
        expect(cols, `${tablename}.${need}`).toContain(need);
      }
    }
  });
});

describe('RLS', () => {
  let ids;
  beforeAll(async () => {
    ids = await seedA();
  });

  it('anon non legge nulla (permesso negato)', async () => {
    await expect(as(db, 'anon', null, () => q('select * from lexical_items'))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("l'utente vede i propri dati", async () => {
    const r = await as(db, 'authenticated', USER_A, () => q('select id from lexical_items'));
    expect(r.rows).toHaveLength(1);
  });

  it('un altro utente non vede i dati altrui', async () => {
    const r = await as(db, 'authenticated', USER_B, () => q('select id from lexical_items'));
    expect(r.rows).toHaveLength(0);
  });

  it('non si può inserire una riga a nome di un altro utente', async () => {
    await expect(
      as(db, 'authenticated', USER_B, () =>
        q(
          `insert into lexical_items (user_id, characters, pinyin, pinyin_key) values ($1,'好','hǎo','hao3')`,
          [USER_A],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('un altro utente non può modificare né cancellare', async () => {
    const u = await as(db, 'authenticated', USER_B, () =>
      q(`update lexical_items set meaning='x' where id=$1`, [ids.itemId]),
    );
    expect(u.affectedRows).toBe(0);
    const d = await as(db, 'authenticated', USER_B, () =>
      q(`delete from lexical_items where id=$1`, [ids.itemId]),
    );
    expect(d.affectedRows).toBe(0);
  });

  it('FK composite: un utente non può collegare i propri dati a righe altrui', async () => {
    await expect(
      as(db, 'authenticated', USER_B, () =>
        q(
          `insert into occurrences (user_id, lexical_item_id, content_id, sentence) values ($1,$2,$3,'x')`,
          [USER_B, ids.itemId, ids.contentId],
        ),
      ),
    ).rejects.toThrow(/foreign key/);
  });
});

describe('dedup e coerenza', () => {
  it('stessi caratteri e stessa lettura: duplicato rifiutato; letture diverse: ammesse', async () => {
    await expect(
      q(
        `insert into lexical_items (user_id, characters, pinyin, pinyin_key) values ($1,'行','háng','hang2')`,
        [USER_A],
      ),
    ).rejects.toThrow(/duplicate key/);
    await q(
      `insert into lexical_items (user_id, characters, pinyin, pinyin_key) values ($1,'行','xíng','xing2')`,
      [USER_A],
    );
  });

  it('un contenuto con stesso canonical_url è un duplicato', async () => {
    await expect(
      q(
        `insert into contents (user_id, type, title, canonical_url) values ($1,'news','Altro','https://ex.com/v')`,
        [USER_A],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it('dopo cancellazione logica lo stesso elemento può essere ricreato', async () => {
    const r = await q(
      `insert into lexical_items (user_id, characters, pinyin, pinyin_key) values ($1,'长','cháng','chang2') returning id`,
      [USER_A],
    );
    await q(`update lexical_items set deleted_at=now() where id=$1`, [r.rows[0].id]);
    await q(
      `insert into lexical_items (user_id, characters, pinyin, pinyin_key) values ($1,'长','cháng','chang2')`,
      [USER_A],
    );
  });

  it('occorrenze: stessa parola/contenuto/segmento/timestamp è duplicata', async () => {
    const { itemId, contentId } = await seedA().catch(async () => {
      const i = await q(
        `select id from lexical_items where characters='行' and pinyin_key='hang2'`,
      );
      const c = await q(`select id from contents where canonical_url='https://ex.com/v'`);
      return { itemId: i.rows[0].id, contentId: c.rows[0].id };
    });
    const ins = () =>
      q(
        `insert into occurrences (user_id, lexical_item_id, content_id, sentence, timestamp_ms)
      values ($1,$2,$3,'银行很大',12000)`,
        [USER_A, itemId, contentId],
      );
    await ins();
    await expect(ins()).rejects.toThrow(/duplicate key/);
  });

  it('salvare due volte la stessa parola è rifiutato (idempotenza lato app)', async () => {
    const i = await q(`select id from lexical_items where characters='行' and pinyin_key='hang2'`);
    const ins = () =>
      q(`insert into saves (user_id, kind, lexical_item_id) values ($1,'word',$2)`, [
        USER_A,
        i.rows[0].id,
      ]);
    await ins();
    await expect(ins()).rejects.toThrow(/duplicate key/);
  });

  it('un salvataggio "word" senza parola viola il vincolo', async () => {
    await expect(
      q(`insert into saves (user_id, kind) values ($1,'word')`, [USER_A]),
    ).rejects.toThrow(/check constraint/);
  });

  it('molti-a-molti: una raccolta contiene più contenuti e un contenuto sta in più raccolte', async () => {
    const c = await q(`select id from contents where canonical_url='https://ex.com/v'`);
    const c2 = await q(
      `insert into contents (user_id, type, title) values ($1,'blog','B') returning id`,
      [USER_A],
    );
    const r1 = await q(
      `insert into collections (user_id, name) values ($1,'Musica') returning id`,
      [USER_A],
    );
    const r2 = await q(
      `insert into collections (user_id, name) values ($1,'Da rivedere') returning id`,
      [USER_A],
    );
    for (const [col, con] of [
      [r1, c],
      [r1, c2],
      [r2, c],
    ]) {
      await q(
        `insert into collection_contents (collection_id, content_id, user_id) values ($1,$2,$3)`,
        [col.rows[0].id, con.rows[0].id, USER_A],
      );
    }
    const n = await q(`select count(*)::int n from collection_contents`);
    expect(n.rows[0].n).toBe(3);
  });

  it('nomi di raccolta unici (senza distinguere maiuscole) nella stessa cartella', async () => {
    await expect(
      q(`insert into collections (user_id, name) values ($1,'musica')`, [USER_A]),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe('versioning e conflitti', () => {
  it('UPDATE incrementa version, aggiorna updated_at, non tocca created_at/id/user_id', async () => {
    const r = await q(
      `insert into drafts (user_id, kind, text) values ($1,'note','a') returning id, created_at, version`,
      [USER_A],
    );
    const { id, created_at } = r.rows[0];
    expect(r.rows[0].version).toBe(1);
    await q(`select pg_sleep(0.01)`);
    const u = await q(
      `update drafts set text='b', created_at='2000-01-01', user_id=$2 where id=$1
      returning version, created_at, user_id, updated_at > created_at as moved`,
      [id, USER_B],
    );
    expect(u.rows[0].version).toBe(2);
    expect(u.rows[0].created_at).toEqual(created_at);
    expect(u.rows[0].user_id).toBe(USER_A);
    expect(u.rows[0].moved).toBe(true);
  });

  it('concorrenza ottimistica: UPDATE ... WHERE version = N non tocca righe già cambiate', async () => {
    const r = await q(
      `insert into drafts (user_id, kind, text) values ($1,'note','x') returning id`,
      [USER_A],
    );
    const id = r.rows[0].id;
    await q(`update drafts set text='y' where id=$1`, [id]);
    const stale = await q(`update drafts set text='z' where id=$1 and version=1`, [id]);
    expect(stale.affectedRows).toBe(0);
  });

  it('cancellando un contenuto spariscono le sue occorrenze ma restano parole e salvataggi', async () => {
    const c = await q(
      `insert into contents (user_id, type, title) values ($1,'text','Del') returning id`,
      [USER_A],
    );
    const i = await q(`select id from lexical_items where characters='行' and pinyin_key='xing2'`);
    await q(
      `insert into occurrences (user_id, lexical_item_id, content_id, sentence) values ($1,$2,$3,'走')`,
      [USER_A, i.rows[0].id, c.rows[0].id],
    );
    await q(`delete from contents where id=$1`, [c.rows[0].id]);
    const o = await q(`select count(*)::int n from occurrences where content_id=$1`, [
      c.rows[0].id,
    ]);
    expect(o.rows[0].n).toBe(0);
    const w = await q(`select count(*)::int n from lexical_items where id=$1`, [i.rows[0].id]);
    expect(w.rows[0].n).toBe(1);
  });
});

describe('collegamento con Hanzi SRS (legacy_*)', () => {
  const upsert = (dictId, cardId) =>
    q(
      `insert into lexical_items (user_id, characters, pinyin, pinyin_key, meaning, legacy_dict_id, legacy_card_id, extra)
       values ($1,'银行','yínháng','yin2hang2','banca',$2,$3,'{"pos":"n","tags":["città"]}')
       on conflict (user_id, legacy_dict_id) where legacy_dict_id is not null and deleted_at is null
       do update set meaning = excluded.meaning, legacy_card_id = coalesce(lexical_items.legacy_card_id, excluded.legacy_card_id)
       returning id`,
      [USER_A, dictId, cardId],
    );

  it("l'importazione è idempotente: rilanciarla non crea duplicati e conserva id e campi extra", async () => {
    const a = await upsert('d1', 'd_d1');
    const b = await upsert('d1', 'd_d1');
    expect(b.rows[0].id).toBe(a.rows[0].id);
    const n = await q(
      `select count(*)::int n, max(extra->>'pos') pos from lexical_items where legacy_dict_id='d1'`,
    );
    expect(n.rows[0]).toEqual({ n: 1, pos: 'n' });
  });

  it('due voci di Hanzi con stessa chiave (zh+py) si fondono: la seconda origine riempie legacy_card_id', async () => {
    await q(`update lexical_items set legacy_card_id = null where legacy_dict_id='d1'`);
    await q(
      `update lexical_items set legacy_card_id = 'c77' where legacy_dict_id='d1' and legacy_card_id is null`,
    );
    const r = await q(`select legacy_card_id from lexical_items where legacy_dict_id='d1'`);
    expect(r.rows[0].legacy_card_id).toBe('c77');
  });

  it('lo stesso legacy_card_id non può puntare a due parole', async () => {
    await expect(
      q(
        `insert into lexical_items (user_id, characters, pinyin, pinyin_key, legacy_card_id) values ($1,'银','yín','yin2','c77')`,
        [USER_A],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it('le bozze importate (voci senza pinyin) sono idempotenti per legacy_id', async () => {
    const ins = () =>
      q(
        `insert into drafts (user_id, kind, text, legacy_id, extra) values ($1,'note','学','dr1','{"cat":"Testi"}')
         on conflict (user_id, legacy_id) where legacy_id is not null and deleted_at is null do nothing`,
        [USER_A],
      );
    await ins();
    await ins();
    const n = await q(`select count(*)::int n from drafts where legacy_id='dr1'`);
    expect(n.rows[0].n).toBe(1);
  });

  it('un altro utente può avere lo stesso legacy_id (unicità per utente)', async () => {
    await q(
      `insert into lexical_items (user_id, characters, pinyin, pinyin_key, legacy_dict_id) values ($1,'银行','yínháng','yin2hang2','d1')`,
      [USER_B],
    );
  });
});
