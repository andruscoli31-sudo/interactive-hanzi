// L'app e le funzioni del server parlano la stessa lingua: la risposta vera delle funzioni passa dal codice dell'app.
import { XMLParser } from 'fast-xml-parser';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
// @ts-expect-error JavaScript puro per Deno
import { handleRequest } from '../../../supabase/functions/_shared/feed-core.js';
// @ts-expect-error JavaScript puro per Deno
import { handleYouTubeRequest } from '../../../supabase/functions/_shared/youtube-core.js';
import { cercaYoutube, RicercaSpenta } from '../../app/youtube';
import { scaricaFeed } from '../../dati/catalogo';

vi.mock('../../app/lessico', () => ({
  annota: async (r: string[]) => r.map((t) => [{ t, p: [] }]),
  indiceHsk: async () => new Map(),
}));
let chiaveYt: string | undefined = 'chiave-di-prova';
const FEED = `<rss><channel><title>播客</title><item><title>第一集</title><link>https://example.com/1</link>
<description>你好</description><enclosure url="https://example.com/1.mp3" type="audio/mpeg"/><pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
const google = async (u: string) =>
  Response.json(
    u.includes('/search?')
      ? {
          items: [
            {
              id: { videoId: 'abcdefghijk' },
              snippet: {
                title: '做火锅',
                channelTitle: '厨房',
                publishedAt: '2026-12-01T00:00:00Z',
              },
            },
          ],
        }
      : {
          items: [
            {
              id: 'abcdefghijk',
              status: { embeddable: true },
              contentDetails: { duration: 'PT1M30S' },
            },
          ],
        },
  );
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('fetch', async (u: string, o?: RequestInit) => {
    if (u.includes('/functions/v1/youtube'))
      return handleYouTubeRequest(new Request(u, o), { fetchFn: google, apiKey: chiaveYt });
    if (u.includes('/functions/v1/feed'))
      return handleRequest(new Request(u, { headers: o?.headers }), {
        XMLParser,
        fetchFn: async () => new Response(FEED, { headers: { 'content-type': 'application/xml' } }),
      });
    throw new TypeError('niente CORS');
  });
});
afterEach(() => vi.unstubAllGlobals());

it('ricerca su YouTube', async () => {
  expect((await cercaYoutube('火锅'))[0]).toMatchObject({
    video: 'abcdefghijk',
    editore: '厨房',
    durata: 90,
  });
});
it('senza chiave la ricerca risulta spenta, non rotta', async () => {
  chiaveYt = undefined;
  await expect(cercaYoutube('火锅')).rejects.toBeInstanceOf(RicercaSpenta);
});
it('feed che il sito non lascia leggere dal browser: passa dalla funzione', async () => {
  const f = await scaricaFeed('https://example.com/podcast.xml');
  expect(f.nome).toBe('播客');
  expect(f.voci[0]).toMatchObject({
    titolo: '第一集',
    audio: 'https://example.com/1.mp3',
    estratto: '你好',
  });
});
