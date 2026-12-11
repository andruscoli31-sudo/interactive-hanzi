import { describe, it, expect } from 'vitest';
import { createRestRemote } from '../src/sync/rest.js';

const res = (status, body) => ({ ok: status < 400, status, json: async () => body });
const mk = (handler) => {
  const calls = [];
  const r = createRestRemote({
    baseUrl: 'https://p.supabase.co/',
    anonKey: 'pub',
    getToken: async () => 'JWT',
    fetchFn: async (u, o = {}) => (calls.push({ u, o }), handler(u, o)),
  });
  return { r, calls };
};

describe('adattatore PostgREST', () => {
  it('legge a pagine e filtra per data', async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
    const { r, calls } = mk(async (u) => res(200, u.includes('offset=0') ? page : [{ id: 'z' }]));
    const rows = await r.select('lexical_items', Date.UTC(2026, 0, 1));
    expect(rows).toHaveLength(1001);
    expect(calls[0].u).toContain(
      '/rest/v1/lexical_items?select=*&updated_at=gt.2026-01-01T00%3A00%3A00.000Z&order=updated_at.asc&limit=1000&offset=0',
    );
    expect(calls[0].o.headers).toMatchObject({ apikey: 'pub', Authorization: 'Bearer JWT' });
  });
  it('le tabelle di collegamento non hanno updated_at', async () => {
    const { r, calls } = mk(async () => res(200, []));
    await r.select('collection_contents');
    expect(calls[0].u).not.toContain('updated_at');
  });
  it('upsert con on_conflict e merge-duplicates; vuoto non chiama', async () => {
    const { r, calls } = mk(async () => res(201, null));
    await r.upsert('saves', [], 'id');
    expect(calls).toHaveLength(0);
    await r.upsert('saves', [{ id: 'a' }], 'id');
    expect(calls[0].u).toContain('/saves?on_conflict=id');
    expect(calls[0].o.method).toBe('POST');
    expect(calls[0].o.headers.Prefer).toContain('merge-duplicates');
    expect(JSON.parse(calls[0].o.body)).toEqual([{ id: 'a' }]);
  });
  it('delete con filtri eq', async () => {
    const { r, calls } = mk(async () => res(204, null));
    await r.remove('collection_contents', { collection_id: 'c', content_id: 'x' });
    expect(calls[0].u).toContain('collection_contents?collection_id=eq.c&content_id=eq.x');
    expect(calls[0].o.method).toBe('DELETE');
  });
  it('errori: messaggio italiano con stato e dettaglio', async () => {
    const { r } = mk(async () => res(401, { message: 'JWT expired' }));
    await expect(r.select('contents')).rejects.toThrow(
      'Lettura di contents non riuscito (401): JWT expired',
    );
  });
  it('tabelle mancanti (404 schema cache): spiega che vanno applicate le migrazioni', async () => {
    const { r } = mk(async () =>
      res(404, {
        code: 'PGRST205',
        message: "Could not find the table 'public.lexical_items' in the schema cache",
      }),
    );
    await expect(r.select('lexical_items')).rejects.toThrow(/applicate le migrazioni/);
    await expect(r.upsert('saves', [{ id: 'a' }], 'id')).rejects.toThrow(/applicate le migrazioni/);
  });
  it('righe con campi diversi vanno in richieste separate (PGRST102), senza null inventati', async () => {
    const { r, calls } = mk(async () => res(201, null));
    await r.upsert(
      'drafts',
      [
        { id: 'a', text: 'x' },
        { id: 'b', text: 'y', legacy_id: 'd2', extra: { hanzi: {} } },
        { id: 'c', text: 'z' },
      ],
      'id',
    );
    expect(calls).toHaveLength(2);
    const bodies = calls.map((c) => JSON.parse(c.o.body));
    expect(bodies[0].map((x) => x.id)).toEqual(['a', 'c']);
    expect(bodies[1]).toEqual([{ id: 'b', text: 'y', legacy_id: 'd2', extra: { hanzi: {} } }]);
    for (const b of bodies)
      for (const row of b) expect(Object.keys(row)).toEqual(Object.keys(b[0]));
  });
});
