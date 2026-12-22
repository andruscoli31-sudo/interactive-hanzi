import { describe, it, expect } from 'vitest';
import {
  handleYouTubeRequest,
  parseDuration,
  normalizeResults,
} from '../../../supabase/functions/_shared/youtube-core.js';

const ID1 = 'abcdefghijk';
const ID2 = 'ABCDEFGHIJK';
const ID3 = '01234567890';
const search = (ids) => ({
  items: ids.map((id) => ({
    id: { videoId: id },
    snippet: {
      title: `T &amp; ${id}`,
      channelTitle: 'Canale',
      publishedAt: '2026-01-02T00:00:00Z',
      description: 'x'.repeat(300),
    },
  })),
});
const videos = (list) => ({
  items: list.map(([id, dur, embeddable = true]) => ({
    id,
    contentDetails: { duration: dur },
    status: { embeddable },
  })),
});
const res = (status, body) => new Response(JSON.stringify(body), { status });
const req = (qs, headers = {}, method = 'GET') =>
  new Request(`https://f.example/youtube?${qs}`, { method, headers });
const mk = (over = {}) => {
  const calls = [];
  const deps = {
    apiKey: 'SEGRETO',
    allowedOrigins: ['https://app.example'],
    cache: new Map(),
    fetchFn: async (u) => {
      calls.push(u);
      return u.includes('/search?')
        ? res(200, search([ID1, ID2, ID3]))
        : res(
            200,
            videos([
              [ID1, 'PT1M5S'],
              [ID2, 'PT1H2M3S', false],
              [ID3, 'P0D'],
            ]),
          );
    },
    ...over,
  };
  return { deps, calls };
};

describe('durata', () => {
  it('converte ISO 8601 in secondi', () => {
    expect(parseDuration('PT1M5S')).toBe(65);
    expect(parseDuration('PT1H2M3S')).toBe(3723);
    expect(parseDuration('PT45S')).toBe(45);
    expect(parseDuration('P1DT1H')).toBe(90000);
    expect(parseDuration('P0D')).toBeNull(); // dirette
    expect(parseDuration('boh')).toBeNull();
  });
});

describe('risultati', () => {
  it('normalizza, decodifica, taglia l’estratto e scarta ciò che non si può incorporare', () => {
    const r = normalizeResults(
      search([ID1, ID2, ID3]),
      videos([
        [ID1, 'PT1M5S'],
        [ID2, 'PT5S', false],
        [ID3, 'P0D'],
      ]),
    );
    expect(r.map((x) => x.id)).toEqual([ID1, ID3]);
    expect(r[0]).toMatchObject({
      title: `T & ${ID1}`,
      channel: 'Canale',
      duration_sec: 65,
      live: false,
    });
    expect(r[0].excerpt).toHaveLength(200);
    expect(r[1].live).toBe(true);
  });
  it('scarta id malformati e video senza dettagli', () => {
    expect(normalizeResults(search(['corto', ID1]), videos([]))).toEqual([]);
  });
});

describe('funzione', () => {
  it('ricerca: due chiamate (search + videos), chiave solo lato server, risposta senza la chiave', async () => {
    const { deps, calls } = mk();
    const r = await handleYouTubeRequest(req('q=你好%20中文&limit=5&duration=short'), deps);
    const body = await r.json();
    expect(r.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.results.map((x) => x.id)).toEqual([ID1, ID3]);
    expect(JSON.stringify(body)).not.toContain('SEGRETO');
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('relevanceLanguage=zh');
    expect(calls[0]).toContain('videoEmbeddable=true');
    expect(calls[0]).toContain('videoDuration=short');
    expect(calls[1]).toContain(`id=${ID1}%2C${ID2}%2C${ID3}`);
  });
  it('cache: la stessa ricerca non consuma quota', async () => {
    const { deps, calls } = mk();
    await handleYouTubeRequest(req('q=abc'), deps);
    const r2 = await handleYouTubeRequest(req('q=ABC'), deps);
    expect(r2.headers.get('x-cache')).toBe('HIT');
    expect(calls).toHaveLength(2);
  });
  it('input non validi: errori chiari in italiano', async () => {
    const { deps, calls } = mk();
    for (const [qs, code] of [
      ['q=', 'bad_request'],
      ['q=' + 'a'.repeat(101), 'bad_request'],
      ['q=x&duration=boh', 'bad_request'],
    ]) {
      const r = await handleYouTubeRequest(req(qs), deps);
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe(code);
    }
    expect((await handleYouTubeRequest(req('q=x', {}, 'POST'), deps)).status).toBe(405);
    expect(calls).toHaveLength(0);
  });
  it('senza chiave sul server: 501 con spiegazione', async () => {
    const { deps } = mk({ apiKey: '' });
    const r = await handleYouTubeRequest(req('q=x'), deps);
    expect(r.status).toBe(501);
    expect((await r.json()).message).toMatch(/YOUTUBE_API_KEY/);
  });
  it('quota esaurita e chiave non valida sono distinte', async () => {
    const quota = mk({
      fetchFn: async () => res(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }),
    });
    const r = await handleYouTubeRequest(req('q=x'), quota.deps);
    expect(r.status).toBe(429);
    expect((await r.json()).error).toBe('quota');
    const bad = mk({
      fetchFn: async () => res(400, { error: { errors: [{ reason: 'keyInvalid' }] } }),
    });
    expect((await (await handleYouTubeRequest(req('q=y'), bad.deps)).json()).error).toBe('bad_key');
  });
  it('filtro sulla chiave pubblica e limite di richieste per indirizzo', async () => {
    const { deps } = mk({
      requireKey: 'pub',
      rate: { max: 2, windowMs: 1000, hits: new Map() },
      now: () => 1,
    });
    expect((await handleYouTubeRequest(req('q=a'), deps)).status).toBe(401);
    const h = { apikey: 'pub', 'x-forwarded-for': '1.2.3.4' };
    expect((await handleYouTubeRequest(req('q=a1'), { ...deps })).status).toBe(401);
    expect((await handleYouTubeRequest(req('q=a2', h), deps)).status).toBe(200);
    expect((await handleYouTubeRequest(req('q=a3', h), deps)).status).toBe(200);
    const r = await handleYouTubeRequest(req('q=a4', h), deps);
    expect(r.status).toBe(429);
    expect((await r.json()).error).toBe('rate');
  });
  it('CORS solo per le origini ammesse', async () => {
    const { deps } = mk();
    const ok = await handleYouTubeRequest(req('q=a', { origin: 'https://app.example' }), deps);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.example');
    const no = await handleYouTubeRequest(req('q=b', { origin: 'https://evil.example' }), deps);
    expect(no.headers.get('access-control-allow-origin')).toBeNull();
    const pre = await handleYouTubeRequest(
      req('q=a', { origin: 'https://app.example' }, 'OPTIONS'),
      deps,
    );
    expect(pre.status).toBe(204);
  });
  it('errore imprevisto: 500 senza dettagli interni', async () => {
    const { deps } = mk({
      fetchFn: async () => {
        throw new Error('boom segreto');
      },
    });
    const r = await handleYouTubeRequest(req('q=x'), deps);
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain('boom');
  });
});
