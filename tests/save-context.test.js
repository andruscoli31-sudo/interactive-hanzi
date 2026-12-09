import { describe, it, expect, beforeAll } from 'vitest';
import { createDb, as, USER_A, USER_B } from './helpers/db.js';

let db;
beforeAll(async () => {
  db = await createDb();
});
const q = (sql, params) => db.query(sql, params);

async function content(user) {
  const r = await q(
    `insert into contents (user_id, type, title, canonical_url) values ($1,'video','Prova',$2) returning id`,
    [user, `https://ex.com/${Math.random()}`],
  );
  return r.rows[0].id;
}

describe('migrazione 5: contesto dei salvataggi', () => {
  it('una frase salvata ricorda fonte, momento, segmento e traduzione', async () => {
    const c = await content(USER_A);
    const r = await q(
      `insert into saves (user_id, kind, content_id, sentence, timestamp_ms, segment_ref, translation)
       values ($1,'sentence',$2,'我们去银行。',19000,'s4','Andiamo in banca.') returning timestamp_ms, segment_ref, translation`,
      [USER_A, c],
    );
    expect(r.rows[0]).toEqual({
      timestamp_ms: 19000,
      segment_ref: 's4',
      translation: 'Andiamo in banca.',
    });
  });

  it('la stessa frase nello stesso punto non si duplica; in un altro punto sì', async () => {
    const c = await content(USER_A);
    const ins = (ts) =>
      q(
        `insert into saves (user_id, kind, content_id, sentence, timestamp_ms, segment_ref)
         values ($1,'sentence',$2,'你好。',$3,'s1')`,
        [USER_A, c, ts],
      );
    await ins(1000);
    await expect(ins(1000)).rejects.toThrow(/saves_sentence_uq|duplicate/);
    await expect(ins(2000)).resolves.toBeDefined();
  });

  it('un timestamp negativo è rifiutato', async () => {
    const c = await content(USER_A);
    await expect(
      q(
        `insert into saves (user_id, kind, content_id, sentence, timestamp_ms) values ($1,'sentence',$2,'x',-5)`,
        [USER_A, c],
      ),
    ).rejects.toThrow();
  });

  it('RLS: un altro utente non vede le frasi salvate', async () => {
    const c = await content(USER_A);
    await q(
      `insert into saves (user_id, kind, content_id, sentence) values ($1,'sentence',$2,'privata')`,
      [USER_A, c],
    );
    const seenByB = await as(db, 'authenticated', USER_B, () =>
      q(`select 1 from saves where sentence = 'privata'`),
    );
    expect(seenByB.rows).toHaveLength(0);
    const seenByA = await as(db, 'authenticated', USER_A, () =>
      q(`select 1 from saves where sentence = 'privata'`),
    );
    expect(seenByA.rows).toHaveLength(1);
  });
});
