import { describe, it, expect } from 'vitest';
import {
  videoIdFromUrl,
  videoIdFromContentId,
  contentIdFor,
  createYtStore,
  contentForVideo,
  YT_KEY,
} from '../src/youtube/content.js';
import { createYouTubeApi, formatDuration } from '../src/youtube/api.js';

const store = () => {
  const d = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const ID = 'dQw4w9WgXcQ';

describe('indirizzi YouTube', () => {
  it('riconosce watch, youtu.be, embed, shorts e m.', () => {
    for (const u of [
      `https://www.youtube.com/watch?v=${ID}&t=5`,
      `https://youtu.be/${ID}?si=x`,
      `https://www.youtube-nocookie.com/embed/${ID}`,
      `https://m.youtube.com/shorts/${ID}`,
      `https://youtube.com/live/${ID}`,
    ])
      expect(videoIdFromUrl(u)).toBe(ID);
  });
  it('scarta altri siti, id malformati e testo qualsiasi', () => {
    for (const u of [
      'https://example.com/watch?v=' + ID,
      'https://www.youtube.com/watch?v=corto',
      'https://www.youtube.com/',
      'boh',
      '',
      null,
    ])
      expect(videoIdFromUrl(u)).toBeNull();
    expect(videoIdFromUrl(`https://evil.com/?u=https://youtu.be/${ID}`)).toBeNull();
  });
  it('id del contenuto reversibile e rigoroso', () => {
    expect(contentIdFor(ID)).toBe(`yt-${ID}`);
    expect(videoIdFromContentId(`yt-${ID}`)).toBe(ID);
    expect(videoIdFromContentId('yt-corto')).toBeNull();
    expect(videoIdFromContentId('demo')).toBeNull();
  });
});

describe('dati ricordati', () => {
  it('titolo, canale e sottotitoli → contenuto per il lettore', () => {
    const st = store();
    const y = createYtStore(st);
    expect(contentForVideo(ID, y)).toMatchObject({
      provider: 'youtube',
      videoId: ID,
      title: 'Video di YouTube',
      source: 'YouTube',
    });
    expect(contentForVideo(ID, y).subtitlesText).toBeUndefined();
    y.remember(ID, { title: 'Lezione', channel: 'Canale' });
    expect(y.setSubtitles(ID, '1\n00:00:01,000 --> 00:00:02,000\n你好\n').ok).toBe(true);
    const again = contentForVideo(ID, createYtStore(st)); // dopo un ricaricamento
    expect(again).toMatchObject({ title: 'Lezione', source: 'YouTube · Canale' });
    expect(again.subtitlesText).toContain('你好');
  });
  it('rifiuta id non validi e sottotitoli enormi; tiene al massimo 30 video', () => {
    const y = createYtStore(store());
    expect(y.setSubtitles('x', 'a').ok).toBe(false);
    expect(y.setSubtitles(ID, 'a'.repeat(500_001)).ok).toBe(false);
    const st = store();
    const z = createYtStore(st);
    for (let i = 0; i < 40; i++)
      z.remember(`abcdefghi${String(i).padStart(2, '0')}`, { title: `v${i}` }, i);
    expect(Object.keys(JSON.parse(st.d[YT_KEY]).videos)).toHaveLength(30);
  });
  it('dati guasti non rompono nulla', () => {
    const st = store();
    st.d[YT_KEY] = '{rotto';
    expect(createYtStore(st).get(ID)).toBeNull();
  });
});

describe('client di ricerca', () => {
  const cfg = { supabaseUrl: 'https://p.supabase.co/', anonKey: 'pub' };
  const ok = (results) => async () => ({
    status: 200,
    ok: true,
    json: async () => ({ ok: true, results }),
  });
  it('chiama la funzione con la sola chiave pubblica', async () => {
    const calls = [];
    const api = createYouTubeApi({
      config: cfg,
      fetchFn: async (u, o) => (
        calls.push([u, o]),
        { status: 200, ok: true, json: async () => ({ ok: true, results: [1] }) }
      ),
    });
    expect(await api.search(' 你好 ', { duration: 'short' })).toEqual([1]);
    expect(calls[0][0]).toBe(
      'https://p.supabase.co/functions/v1/youtube?q=%E4%BD%A0%E5%A5%BD&duration=short',
    );
    expect(calls[0][1].headers).toEqual({ apikey: 'pub' }); // chiave non JWT: niente Bearer
  });
  it('errori chiari: senza chiave, offline, rete, quota, rifiuto', async () => {
    const msg = async (config, fetchFn, isOnline) =>
      createYouTubeApi({ config, fetchFn, isOnline })
        .search('x')
        .catch((e) => e.message);
    expect(await msg({ ...cfg, anonKey: '' }, ok([]))).toMatch(/chiave pubblica/);
    expect(await msg(cfg, ok([]), () => false)).toMatch(/offline/);
    expect(
      await msg(cfg, async () => {
        throw new TypeError('x');
      }),
    ).toMatch(/connessione/);
    expect(
      await msg(cfg, async () => ({
        status: 429,
        ok: false,
        json: async () => ({ ok: false, error: 'quota' }),
      })),
    ).toMatch(/limite giornaliero/);
    expect(
      await msg(cfg, async () => ({ status: 401, ok: false, json: async () => ({}) })),
    ).toMatch(/rifiutato/);
    expect(
      await createYouTubeApi({ config: cfg, fetchFn: ok([]) })
        .search('  ')
        .catch((e) => e.message),
    ).toBe('Scrivi cosa cercare.');
  });
  it('durata leggibile', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3723)).toBe('1:02:03');
    expect(formatDuration(null)).toBe('in diretta');
  });
});
