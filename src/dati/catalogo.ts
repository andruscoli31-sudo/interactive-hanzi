// Contenuti disponibili: catalogo raccolto da GitHub Actions, letture dell'app, fonti dell'utente, salvati. Un solo punto per trovarli.
import type { Parola } from '../core/annota';
import { livelloFonte } from '../core/consigli';
import { livelloTesto } from '../core/livello';
import { hasZh } from '../core/pinyin';
import { annota, indiceHsk } from '../app/lessico';
import { chiavePubblica, nellApk, SUPABASE_URL } from '../app/accesso';
import { crea, db } from './stato';
import type { Contenuto, Fonte, Riga, Testo, Tipo } from './tipi';

interface VoceCompatta {
  id: string;
  f: string;
  t: string[];
  e?: string[];
  u: string;
  v?: string;
  a?: string;
  s?: number;
  i?: string;
  q: string;
  l: number;
  x?: 1;
}
interface LetturaCompatta {
  id: string;
  k: Tipo;
  m: string;
  d: number;
  t: string[];
  it: string;
  a: string;
  r: { t: string[]; it: string }[];
}
export interface Catalogo {
  pronto: boolean;
  errore: string | null;
  aggiornato: string | null;
  fonti: Map<string, Fonte>;
  voci: Contenuto[];
  letture: Contenuto[];
  mie: Contenuto[];
}
export const catalogo = crea<Catalogo>({
  pronto: false,
  errore: null,
  aggiornato: null,
  fonti: new Map(),
  voci: [],
  letture: [],
  mie: [],
});
const testiApp = new Map<string, Testo>();

export const espandi = (t: readonly string[]): Parola[] =>
  t.map((x) => {
    const i = x.lastIndexOf('|');
    return i > 0 && hasZh(x) ? { t: x.slice(0, i), p: x.slice(i + 1).split(' ') } : { t: x, p: [] };
  });

interface Novita {
  aggiornato: string;
  fonti: Fonte[];
  voci: VoceCompatta[];
}
/** L'APK contiene il catalogo del giorno in cui è stata fatta: quello nuovo si legge dal sito, se c'è rete. */
const SITO = 'https://andruscoli31-sudo.github.io/interactive-hanzi/data/';

export async function caricaCatalogo(): Promise<void> {
  const base = `${import.meta.env.BASE_URL}data/`;
  const json = async <T>(f: string, da = base): Promise<T> => {
    const r = await fetch(da + f);
    if (!r.ok) throw new Error(f);
    return r.json() as Promise<T>;
  };
  const [cat, let_] = await Promise.allSettled([
    nellApk()
      ? json<Novita>('catalogo.json', SITO).catch(() => json<Novita>('catalogo.json'))
      : json<Novita>('catalogo.json'),
    json<LetturaCompatta[]>('letture.json'),
  ]);
  const c = { ...catalogo.get(), pronto: true, errore: null as string | null };
  if (cat.status === 'fulfilled') {
    c.aggiornato = cat.value.aggiornato;
    c.fonti = new Map(cat.value.fonti.map((f) => [f.id, f]));
    c.voci = cat.value.voci.flatMap((v) => {
      const f = c.fonti.get(v.f);
      return f ? [daVoce(v, f)] : [];
    });
  } else
    c.errore =
      'Le novità non si caricano: controlla la connessione. Letture e salvati funzionano lo stesso.';
  if (let_.status === 'fulfilled') {
    c.letture = let_.value.map((l) => {
      const righe: Riga[] = l.r.map((r) => ({ t: espandi(r.t), it: r.it }));
      testiApp.set(l.id, {
        id: l.id,
        righe,
        origine: 'app',
        aggiornato: '2026-12-21T00:00:00.000Z',
      });
      return {
        id: l.id,
        tipo: l.k,
        tema: l.m,
        titolo: espandi(l.t),
        titoloIt: l.it,
        estratto: righe.slice(0, 2).flatMap((r) => r.t),
        editore: l.a,
        fonteId: `app-${l.k}`,
        url: null,
        video: null,
        audio: null,
        durata: null,
        img: null,
        quando: '2026-12-21T00:00:00.000Z',
        livello: l.d,
        studenti: true,
      };
    });
  }
  c.mie = (await db.cache.toArray().catch(() => []))
    .filter((x) => x.fonte.startsWith('mia-'))
    .map((x) => x.contenuto);
  catalogo.set(c);
}
function daVoce(v: VoceCompatta, f: Fonte): Contenuto {
  return {
    id: v.id,
    tipo: f.tipo,
    tema: f.tema,
    titolo: espandi(v.t),
    estratto: espandi(v.e ?? []),
    editore: f.nome,
    fonteId: f.id,
    url: v.u,
    video: v.v ?? null,
    audio: v.a ?? null,
    durata: v.s ?? null,
    img: v.i ?? null,
    quando: v.q,
    // Per chi studia vale il livello dichiarato dalla fonte: il titolo da solo dice poco.
    livello: f.studenti ? Math.round(livelloFonte(f.livello)) : v.l,
    studenti: !!f.studenti,
    soloFuori: v.x === 1,
  };
}

/** Un contenuto ovunque sia: catalogo, letture, fonti mie, salvati, già visti. */
export async function trova(id: string): Promise<Contenuto | null> {
  const c = catalogo.get();
  return (
    c.voci.find((x) => x.id === id) ??
    c.letture.find((x) => x.id === id) ??
    c.mie.find((x) => x.id === id) ??
    (await db.salvati.get(id))?.contenuto ??
    (await db.cache.get(id))?.contenuto ??
    (/^v-[\w-]{11}$/.test(id) ? contenutoVideo(id.slice(2), '') : null)
  );
}
export const testoDi = async (id: string): Promise<Testo | null> =>
  (await db.testi.get(id)) ?? testiApp.get(id) ?? null;
export const testoApp = (id: string): Testo | undefined => testiApp.get(id);

/** Ricorda i contenuti aperti, così restano raggiungibili anche quando escono dal catalogo. */
export const ricorda = (c: Contenuto) =>
  db.cache.put({ id: c.id, fonte: 'visto', contenuto: c }).catch(() => undefined);

const vuoto = {
  tema: '',
  estratto: [],
  durata: null,
  livello: 0,
  studenti: false,
  bili: null,
  audio: null,
  video: null,
  img: null,
};
export function contenutoVideo(id: string, titolo: string, canale = 'YouTube'): Contenuto {
  return {
    ...vuoto,
    id: `v-${id}`,
    tipo: 'video',
    titolo: [{ t: titolo || 'Video di YouTube', p: [] }],
    editore: canale,
    fonteId: 'mio',
    url: `https://www.youtube.com/watch?v=${id}`,
    video: id,
    img: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    quando: new Date().toISOString(),
  };
}
export function contenutoMio(
  p: Partial<Contenuto> & { id: string; tipo: Tipo },
  titolo: string,
): Contenuto {
  return {
    ...vuoto,
    editore: '',
    fonteId: 'mio',
    url: null,
    quando: new Date().toISOString(),
    titolo: [{ t: titolo, p: [] }],
    ...p,
  };
}
/** Aggiunge parole, pinyin e livello a un contenuto dell'utente. */
export async function completa(c: Contenuto): Promise<Contenuto> {
  const testo = (p: Parola[]) => p.map((x) => x.t).join('');
  if (c.titolo.some((p) => p.p.length)) return c;
  if (!hasZh(testo(c.titolo)) && !hasZh(testo(c.estratto))) return c;
  const [titolo, estratto] = await annota([testo(c.titolo), testo(c.estratto)]);
  return {
    ...c,
    titolo,
    estratto,
    livello: c.livello || livelloTesto([...titolo, ...estratto], await indiceHsk(), 0.8),
  };
}

// ---------- fonti dell'utente ----------
export interface VoceFeed {
  titolo: string;
  url: string;
  estratto: string;
  img: string | null;
  audio: string | null;
  quando: string;
}
/** Legge RSS 2.0, RDF e Atom nel browser. */
export function leggiFeed(xml: string): { nome: string; voci: VoceFeed[] } | null {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  if (d.querySelector('parsererror')) return null;
  const nodi = [...d.getElementsByTagName('item'), ...d.getElementsByTagName('entry')];
  if (!nodi.length) return null;
  const t = (e: Element, ...n: string[]) =>
    n.map((x) => e.getElementsByTagName(x)[0]?.textContent?.trim()).find(Boolean) ?? '';
  const puro = (h: string) =>
    (new DOMParser().parseFromString(h, 'text/html').body.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const sicuro = (u: string | null | undefined) =>
    u && /^https?:\/\//.test(u) ? u.replace(/^http:/, 'https:') : null;
  const voci = nodi.slice(0, 40).flatMap((e) => {
    const link = [...e.getElementsByTagName('link')].find(
      (l) => l.getAttribute('rel') !== 'enclosure',
    );
    const enc = e.getElementsByTagName('enclosure')[0];
    const corpo = t(e, 'description', 'summary', 'content:encoded', 'content');
    const url =
      sicuro(link?.getAttribute('href') ?? link?.textContent?.trim()) ?? sicuro(t(e, 'guid', 'id'));
    const titolo = puro(t(e, 'title'));
    if (!url || !titolo) return [];
    const media =
      e.getElementsByTagName('media:thumbnail')[0] ?? e.getElementsByTagName('media:content')[0];
    return [
      {
        titolo,
        url,
        estratto: puro(corpo).slice(0, 170),
        img: sicuro(media?.getAttribute('url') ?? /<img[^>]+src=["']([^"']+)/i.exec(corpo)?.[1]),
        audio:
          enc && /audio/.test(enc.getAttribute('type') ?? '')
            ? sicuro(enc.getAttribute('url'))
            : null,
        quando: new Date(
          Date.parse(t(e, 'pubDate', 'published', 'updated', 'dc:date')) || Date.now(),
        ).toISOString(),
      },
    ];
  });
  return { nome: puro(d.getElementsByTagName('title')[0]?.textContent ?? '') || 'Fonte', voci };
}
/** Prima direttamente dal sito; se il sito non lo permette ai browser, tramite la funzione `feed` di Supabase, se pubblicata. */
export async function scaricaFeed(url: string): Promise<{ nome: string; voci: VoceFeed[] }> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const f = r.ok ? leggiFeed(await r.text()) : null;
    if (f?.voci.length) return f;
  } catch {
    /* sito che non permette la lettura diretta: si prova con la funzione */
  }
  const vecchia = (() => {
    try {
      return (
        (JSON.parse(localStorage.getItem('ih.config') ?? 'null') as { anonKey?: string } | null)
          ?.anonKey ?? null
      );
    } catch {
      return null;
    }
  })();
  const servizi = [
    { u: `${SUPABASE_URL}/functions/v1/feed`, k: chiavePubblica },
    ...(vecchia
      ? [{ u: 'https://efbbdrjjtebllokjvvxb.supabase.co/functions/v1/feed', k: vecchia }]
      : []),
  ];
  for (const s of servizi) {
    try {
      const r = await fetch(`${s.u}?${new URLSearchParams({ url, mode: 'feed' })}`, {
        headers: { apikey: s.k },
        signal: AbortSignal.timeout(15000),
      });
      const b = (await r.json()) as {
        ok?: boolean;
        feed?: { title?: string };
        items?: Record<string, unknown>[];
      };
      if (!b.ok || !b.items?.length) continue;
      const x = (v: unknown) => (typeof v === 'string' ? v : '');
      const media = (i: Record<string, unknown>) => (i.media ?? {}) as Record<string, unknown>;
      return {
        nome: b.feed?.title ?? 'Fonte',
        voci: b.items.map((i) => ({
          titolo: x(i.title),
          url: x(i.url),
          estratto: x(i.excerpt).slice(0, 170),
          img: x(media(i).image) || null,
          audio: x(media(i).type).startsWith('audio/') ? x(media(i).url) || null : null,
          quando: x(i.published_at) || new Date().toISOString(),
        })),
      };
    } catch {
      /* si prova il prossimo */
    }
  }
  throw new Error(
    'Questo sito non permette la lettura diretta, oppure l’indirizzo non è un feed RSS. Puoi comunque aggiungere i singoli link.',
  );
}
const impronta = (s: string) => {
  let h = 5381;
  for (const c of s) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
};
export async function aggiornaFonte(f: Fonte): Promise<number> {
  const { voci } = await scaricaFeed(f.feed);
  const testi = await annota(voci.flatMap((v) => [v.titolo, v.estratto]));
  const hsk = await indiceHsk();
  const righe = voci.slice(0, 20).map((v, i) => {
    const titolo = testi[i * 2];
    const estratto = testi[i * 2 + 1];
    const yt = /[?&]v=([\w-]{11})/.exec(v.url)?.[1] ?? null;
    const contenuto: Contenuto = {
      ...vuoto,
      id: yt ? `v-${yt}` : `m-${impronta(v.url)}`,
      tipo: v.audio ? 'podcast' : yt ? 'video' : f.tipo,
      tema: f.tema,
      titolo,
      estratto,
      editore: f.nome,
      fonteId: f.id,
      url: v.url,
      video: yt,
      audio: v.audio,
      img: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : v.img,
      quando: v.quando,
      livello: livelloTesto([...titolo, ...estratto], hsk, 0.8),
    };
    return { id: contenuto.id, fonte: f.id, contenuto };
  });
  await db.transaction('rw', db.cache, async () => {
    await db.cache.where('fonte').equals(f.id).delete();
    await db.cache.bulkPut(righe);
  });
  const altre = catalogo.get().mie.filter((c) => c.fonteId !== f.id);
  catalogo.set({ ...catalogo.get(), mie: [...righe.map((r) => r.contenuto), ...altre] });
  return righe.length;
}
export async function aggiornaMieFonti(): Promise<void> {
  const ultimo = Number(localStorage.getItem('ih2.fontiMie') ?? 0);
  if (Date.now() - ultimo < 2 * 3600_000 || !navigator.onLine) return;
  const fonti = await db.fonti.toArray();
  if (!fonti.length) return;
  localStorage.setItem('ih2.fontiMie', String(Date.now()));
  await Promise.allSettled(fonti.map(aggiornaFonte));
}
