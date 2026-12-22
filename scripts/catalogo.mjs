// Raccoglie i contenuti dalle fonti ufficiali (RSS e Atom) e scrive public/data/catalogo.json: solo titolo, breve
// estratto, immagine collegata, editore e link. Gira in GitHub Actions ogni poche ore e in locale con `npm run catalogo`.
// Se una fonte non risponde si tengono le sue voci dell'ultima versione pubblicata. Nessuna chiave, nessuno scraping.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { XMLParser } from 'fast-xml-parser';
import * as OpenCC from 'opencc-js';
import { creaAnnota } from '../src/core/annota.ts';
import { parseDizionario } from '../src/core/dizionario.ts';
import { livelloTesto } from '../src/core/livello.ts';
import { hasZh } from '../src/core/pinyin.ts';

const PUBBLICATO =
  process.env.CATALOGO_PUBBLICATO ??
  'https://andruscoli31-sudo.github.io/interactive-hanzi/data/catalogo.json';
const UA = 'Mozilla/5.0 (compatible; InteractiveHanzi/2; feed reader)';
const jieba = createRequire(import.meta.url)('jieba-wasm');
const dict = parseDizionario(readFileSync('public/dict/cedict.tsv', 'utf8'));
const annota = creaAnnota((t) => jieba.cut(t, true), dict);
const hsk = new Map(
  Object.entries(JSON.parse(readFileSync('public/dict/hsk.json', 'utf8'))).flatMap(([l, w]) =>
    w.map((x) => [x, Number(l)]),
  ),
);
const semplifica = (OpenCC.Converter ?? OpenCC.default.Converter)({ from: 't', to: 'cn' });
const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  cdataPropName: false,
  processEntities: true,
  htmlEntities: true,
});
const { fonti } = JSON.parse(readFileSync('catalogo/fonti.json', 'utf8'));

const arr = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const txt = (x) =>
  x === undefined || x === null ? '' : typeof x === 'object' ? String(x['#text'] ?? '') : String(x);
const ENT = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  mdash: '—',
  middot: '·',
};
const pulisci = (h) =>
  txt(h)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n] ?? m)
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/#[^\s#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const https = (u) =>
  u
    ? txt(u)
        .trim()
        .replace(/^http:\/\//, 'https://')
    : null;
const secondi = (d) => {
  const s = txt(d);
  if (!s) return null;
  const p = s.split(':').map(Number);
  return p.some(Number.isNaN) ? null : Math.round(p.reduce((a, b) => a * 60 + b, 0));
};
const iso = (d) => {
  const t = Date.parse(txt(d));
  return Number.isNaN(t) ? null : new Date(Math.min(t, Date.now())).toISOString();
};
const hash = (s) => {
  let h = 5381;
  for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
};
/** Compatta le parole: «parola|sillaba sillaba» per il cinese, testo nudo per il resto. */
const compatta = (p) => p.map((x) => (x.p.length ? `${x.t}|${x.p.join(' ')}` : x.t));

async function prendi(url, ms = 25000) {
  const r = await fetch(url, {
    headers: {
      'user-agent': UA,
      accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    },
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

function voci(fonte, testo) {
  const doc = xml.parse(testo);
  const canale = doc.rss?.channel ?? doc['rdf:RDF'] ?? {};
  const righe = doc.feed ? arr(doc.feed.entry) : arr(canale.item ?? doc['rdf:RDF']?.item);
  const imgFonte = https(canale['itunes:image']?.['@href'] ?? canale.image?.url);
  return righe.slice(0, 40).flatMap((e) => {
    const video = txt(e['yt:videoId']) || null;
    const links = arr(e.link);
    const url =
      https(
        typeof links[0] === 'object'
          ? ((links.find((l) => l['@rel'] !== 'enclosure') ?? links[0])['@href'] ?? txt(links[0]))
          : links[0],
      ) ||
      https(e.guid) ||
      '';
    if (url.includes('/shorts/')) return [];
    const enc = arr(e.enclosure).find(
      (x) => /audio/.test(x['@type'] ?? '') || /\.(mp3|m4a)/.test(x['@url'] ?? ''),
    );
    if (fonte.tipo === 'podcast' && !enc) return [];
    const corpo =
      txt(e.description) ||
      txt(e['media:group']?.['media:description']) ||
      txt(e.summary) ||
      txt(e['content:encoded']) ||
      txt(e.content);
    const media =
      arr(e['media:thumbnail'])[0]?.['@url'] ??
      arr(e['media:content']).find((m) => !m['@medium'] || m['@medium'] === 'image')?.['@url'] ??
      arr(e['media:group']?.['media:content']).find((m) => m['@medium'] === 'image')?.['@url'];
    const enclImg = arr(e.enclosure).find((x) => /image/.test(x['@type'] ?? ''))?.['@url'];
    const inline = /<img[^>]+src=["']([^"']+)/i.exec(`${corpo}${txt(e['content:encoded'])}`)?.[1];
    const img = video
      ? `https://i.ytimg.com/vi/${video}/hqdefault.jpg`
      : https(
          media ??
            enclImg ??
            e['itunes:image']?.['@href'] ??
            inline ??
            (enc ? (imgFonte ?? fonte.immagine) : null),
        );
    const titolo = pulisci(e.title).slice(0, 160);
    // Senza caratteri cinesi nel titolo non è materiale da leggere: si scarta.
    if (!hasZh(titolo) || !(url || enc)) return [];
    return [
      {
        titolo,
        url,
        video,
        audio: enc ? https(enc['@url']) : null,
        durata: secondi(e['itunes:duration']),
        img: img && /^https:/.test(img) ? img : null,
        quando: iso(e.pubDate ?? e.published ?? e.updated ?? e['dc:date']),
        estratto: pulisci(corpo),
      },
    ];
  });
}

function rifinisci(fonte, v) {
  const t = semplifica(v.titolo);
  const eCinese = hasZh(t);
  // Per i video le descrizioni sono quasi sempre pubblicità: si tiene l'estratto solo per testi e podcast in cinese.
  let e = fonte.tipo === 'video' || fonte.tipo === 'musica' ? '' : semplifica(v.estratto);
  if ((e.match(/[㐀-鿿]/g) ?? []).length < 12) e = '';
  if (e.length > 170) e = `${e.slice(0, 170).replace(/[，、,\s]*$/, '')}…`;
  const pt = annota(t);
  const pe = e ? annota(e) : [];
  return {
    id: `${fonte.tipo === 'notizie' ? 'n' : fonte.tipo === 'podcast' ? 'p' : v.video ? 'v' : 'b'}-${v.video ?? hash(v.audio ?? v.url)}`,
    f: fonte.id,
    t: eCinese ? compatta(pt) : [t],
    ...(t !== v.titolo ? { o: v.titolo } : {}),
    ...(pe.length ? { e: compatta(pe) } : {}),
    u: v.url || fonte.sito,
    ...(v.video ? { v: v.video } : {}),
    ...(v.audio ? { a: v.audio } : {}),
    ...(v.durata ? { s: v.durata } : {}),
    ...(v.img ? { i: v.img } : {}),
    q: v.quando ?? new Date().toISOString(),
    l: eCinese ? livelloTesto([...pt, ...pe], hsk, 0.8) : 0,
  };
}

async function inParallelo(lista, n, fn) {
  const out = new Array(lista.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < lista.length) {
        const k = i++;
        out[k] = await fn(lista[k]);
      }
    }),
  );
  return out;
}

let prima = { voci: [] };
try {
  prima = JSON.parse(await prendi(PUBBLICATO, 15000));
} catch {
  /* prima pubblicazione: nessuna versione precedente */
}

const esiti = [];
const tutte = (
  await inParallelo(fonti, 14, async (fonte) => {
    for (let prova = 0; prova < 2; prova++) {
      try {
        const v = voci(fonte, await prendi(fonte.feed))
          .sort((a, b) => (b.quando ?? '').localeCompare(a.quando ?? ''))
          .slice(0, fonte.max);
        if (!v.length) throw new Error('nessuna voce');
        esiti.push({ id: fonte.id, ok: true, n: v.length });
        return v.map((x) => rifinisci(fonte, x));
      } catch (e) {
        if (prova) {
          const vecchie = prima.voci.filter((x) => x.f === fonte.id);
          esiti.push({
            id: fonte.id,
            ok: false,
            n: vecchie.length,
            errore: String(e.message).slice(0, 80),
          });
          return vecchie;
        }
      }
    }
    return [];
  })
).flat();

// Un video si può incorporare solo se il servizio oEmbed ufficiale di YouTube risponde: gli altri si aprono su YouTube.
const giaNoti = new Map(prima.voci.filter((x) => x.v).map((x) => [x.v, x.x]));
await inParallelo(
  tutte.filter((x) => x.v),
  20,
  async (x) => {
    if (giaNoti.has(x.v)) {
      if (giaNoti.get(x.v)) x.x = 1;
      return;
    }
    try {
      const r = await fetch(
        `https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D${x.v}`,
        { signal: AbortSignal.timeout(12000) },
      );
      if (r.status === 401 || r.status === 403) x.x = 1;
    } catch {
      /* nel dubbio si prova a incorporare: il lettore gestisce il rifiuto */
    }
  },
);

// La stessa immagine su molte voci di un sito è il suo logo: meglio il segnaposto dell'app.
const volte = new Map();
for (const x of tutte) if (x.i && !x.a) volte.set(x.i, (volte.get(x.i) ?? 0) + 1);
for (const x of tutte) if (volte.get(x.i) > 1) delete x.i;

const viste = new Set();
const uniche = tutte
  .filter((x) => !viste.has(x.id) && viste.add(x.id))
  .sort((a, b) => b.q.localeCompare(a.q));
const vive = new Set(uniche.map((x) => x.f));
mkdirSync('public/data', { recursive: true });
writeFileSync(
  'public/data/catalogo.json',
  JSON.stringify({
    versione: 1,
    aggiornato: new Date().toISOString(),
    fonti: fonti.filter((f) => vive.has(f.id)).map(({ max, ...f }) => f),
    voci: uniche,
  }),
);
writeFileSync(
  'public/data/libreria.json',
  JSON.stringify(JSON.parse(readFileSync('catalogo/libreria.json', 'utf8'))),
);
writeFileSync(
  'public/data/esito-fonti.json',
  JSON.stringify(esiti.sort((a, b) => a.id.localeCompare(b.id))),
);
const ko = esiti.filter((e) => !e.ok);
console.log(
  `Fonti: ${esiti.length - ko.length} attive, ${ko.length} con errore. Voci: ${uniche.length}, non incorporabili: ${uniche.filter((x) => x.x).length}`,
);
for (const e of ko) console.log(`  ✗ ${e.id}: ${e.errore} (tenute ${e.n} voci)`);
if (uniche.length < 200) {
  console.error('Troppo poche voci: il catalogo non si pubblica.');
  process.exit(1);
}
