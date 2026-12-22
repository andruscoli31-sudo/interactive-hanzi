// Sincronizzazione provata su un vero Postgres (in memoria) con il file SQL che si incolla in Supabase. File IDENTICO nei due repository.
// @vitest-environment node
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import Dexie from 'dexie';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MotoreSincro, portaDexie, SincroFerma } from './sincro';
import type { Remoto, RigaRemota } from './sincro';

const sql = readFileSync('supabase/hanzi-comune.sql', 'utf8');
const ANNA = '00000000-0000-4000-8000-000000000001';
const BRUNO = '00000000-0000-4000-8000-000000000002';
let pg: PGlite;
async function come<T>(utente: string | null, f: () => Promise<T>): Promise<T> {
  await pg.exec(
    `set role ${utente ? 'authenticated' : 'anon'}; select set_config('prova.uid', '${utente ?? ''}', false);`,
  );
  try {
    return await f();
  } finally {
    await pg.exec('reset role');
  }
}
const remoto = (utente: () => string | null): Remoto => ({
  utente: async () => utente(),
  scarica: (app, dopo, limite) =>
    come(
      utente(),
      async () =>
        (
          await pg.query<RigaRemota>(
            "select app, tabella, riga_id as id, to_json(aggiornato)#>>'{}' as aggiornato, eliminato, dispositivo, dati, seq::int from public.hanzi_righe where app=$1 and seq>$2 order by seq limit $3",
            [app, dopo, limite],
          )
        ).rows,
    ),
  invia: (righe) =>
    come(
      utente(),
      async () =>
        (
          await pg.query<{ n: number }>('select public.hanzi_invia($1::jsonb) as n', [
            JSON.stringify(righe),
          ])
        ).rows[0].n,
    ),
});
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key); insert into auth.users values ('${ANNA}'), ('${BRUNO}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prova.uid', true), '')::uuid $$;
    create table public.backups (id uuid default gen_random_uuid(), user_id uuid, created_at timestamptz default now(), payload jsonb);
    insert into public.backups (user_id, payload) values ('${ANNA}', '{"deviceId":"tel"}');`);
  await pg.exec(sql);
  // Si può incollare due volte senza danni.
  await pg.exec(sql);
}, 60000);
beforeEach(() =>
  pg.exec('truncate public.hanzi_righe, public.hanzi_storia, public.hanzi_contatori'),
);

let n = 0;
interface R {
  id: string;
  testo: string;
  aggiornato: string;
}
function dispositivo(
  nome: string,
  utente: () => string | null,
  app = 'interactive',
  tabella = 'note',
) {
  const db = new Dexie(`d${++n}`);
  db.version(1).stores({ [tabella]: 'id' });
  const m = new MotoreSincro(portaDexie(app, db, { [tabella]: {} }), remoto(utente), nome, {
    nome: `s${n}`,
  });
  return { t: db.table<R, string>(tabella), m };
}
const riga = (id: string, testo: string, quando: string): R => ({ id, testo, aggiornato: quando });
const G = (g: number) => `2026-12-0${g}T10:00:00.000Z`;

describe('file SQL', () => {
  it('riempie il dispositivo dei backup esistenti', async () => {
    expect((await pg.query('select device_id from public.backups')).rows).toEqual([
      { device_id: 'tel' },
    ]);
  });
  it('senza accesso non si legge e non si scrive', async () => {
    await expect(remoto(() => null).scarica('interactive', 0, 10)).rejects.toThrow(
      /permission denied/,
    );
    await expect(remoto(() => null).invia([])).rejects.toThrow(/permission denied/);
  });
  it('non si scrive nelle tabelle saltando la funzione', async () => {
    await expect(
      come(ANNA, () =>
        pg.query(
          `insert into public.hanzi_righe (user_id, app, tabella, riga_id, seq, aggiornato) values ('${ANNA}','ponte','arrivi','x',1,now())`,
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(come(ANNA, () => pg.query('delete from public.hanzi_righe'))).rejects.toThrow(
      /permission denied/,
    );
  });
  it('gli arrivi del ponte non cambiano mai dopo la prima scrittura', async () => {
    const r = remoto(() => ANNA);
    const a = {
      app: 'ponte',
      tabella: 'arrivi',
      id: 'a',
      aggiornato: G(1),
      eliminato: false,
      dispositivo: 'x',
      dati: { zh: '茶' },
    };
    expect(await r.invia([a])).toBe(1);
    expect(
      await r.invia([
        { ...a, aggiornato: G(2), dati: { zh: '酒' } },
        { ...a, aggiornato: G(3), eliminato: true, dati: null },
      ]),
    ).toBe(0);
    expect((await r.scarica('ponte', 0, 10))[0].dati).toEqual({ zh: '茶' });
  });
});
describe('due dispositivi', () => {
  it('i dati passano, vince la modifica più recente e resta la versione di prima', async () => {
    const a = dispositivo('a', () => ANNA);
    const b = dispositivo('b', () => ANNA);
    await a.t.put(riga('1', 'telefono', G(1)));
    await b.t.put(riga('2', 'tablet', G(1)));
    await a.m.sincronizza();
    await b.m.sincronizza();
    await a.m.sincronizza();
    expect(await a.t.toArray()).toEqual(await b.t.toArray());
    // Modifiche alla stessa riga sui due dispositivi, senza rete.
    await a.t.put(riga('1', 'vecchia', '2027-01-01T10:00:00.000Z'));
    await b.t.put(riga('1', 'nuova', '2027-01-01T11:00:00.000Z'));
    // Le date nel futuro si riportano a oggi sul server: si usano date passate ma successive alle prime.
    await a.t.put(riga('1', 'vecchia', G(2)));
    await b.t.put(riga('1', 'nuova', G(3)));
    await b.m.sincronizza();
    await a.m.sincronizza();
    await b.m.sincronizza();
    expect((await a.t.get('1'))!.testo).toBe('nuova');
    expect((await b.t.get('1'))!.testo).toBe('nuova');
    expect(
      (await pg.query<{ c: number }>('select count(*)::int c from public.hanzi_storia')).rows[0].c,
    ).toBeGreaterThan(0);
  });
  it('un’eliminazione arriva all’altro dispositivo; un giro senza novità non invia nulla', async () => {
    const a = dispositivo('a', () => ANNA);
    const b = dispositivo('b', () => ANNA);
    await a.t.bulkPut([riga('1', 'x', G(1)), riga('2', 'y', G(1))]);
    await a.m.sincronizza();
    await b.m.sincronizza();
    expect(await b.m.sincronizza()).toEqual({ scaricate: 0, inviate: 0 });
    await b.t.delete('1');
    await b.m.sincronizza();
    await a.m.sincronizza();
    expect((await a.t.toArray()).map((r) => r.id)).toEqual(['2']);
  });
  it('un altro utente non vede nulla, e lo stesso dispositivo non mescola due account', async () => {
    let chi = ANNA;
    const a = dispositivo('a', () => chi);
    const b = dispositivo('b', () => BRUNO);
    await a.t.put(riga('1', 'x', G(1)));
    await a.m.sincronizza();
    await b.m.sincronizza();
    expect(await b.t.count()).toBe(0);
    chi = BRUNO;
    await expect(a.m.sincronizza()).rejects.toMatchObject({ motivo: 'altro-utente' });
    await a.m.scollega();
    await a.m.sincronizza();
    await b.m.sincronizza();
    expect(await b.t.count()).toBe(1);
  });
  it('se spariscono quasi tutti i dati si ferma', async () => {
    const a = dispositivo('a', () => ANNA);
    await a.t.bulkPut(Array.from({ length: 80 }, (_, k) => riga(String(k), 'x', G(1))));
    await a.m.sincronizza();
    await a.t.clear();
    await expect(a.m.sincronizza()).rejects.toBeInstanceOf(SincroFerma);
    expect(
      (
        await pg.query<{ c: number }>(
          'select count(*)::int c from public.hanzi_righe where not eliminato',
        )
      ).rows[0].c,
    ).toBe(80);
    expect((await a.m.sincronizza({ eliminaTutto: true })).inviate).toBe(80);
  });
});
