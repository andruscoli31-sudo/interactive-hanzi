// Lettura di feed RSS/Atom e di pagine web: logica pura, senza API di Deno, testata in tests/feed-*.test.js.
// La funzione Supabase `feed` (supabase/functions/feed/index.ts) è solo un involucro attorno a handleRequest().
// Regole del brief: restituire SOLO titolo, link ed estratto (mai il testo completo di articoli protetti).

export const TYPES = ['video', 'music', 'news', 'text', 'blog', 'other'];
export const MAX_ITEMS = 50;
export const EXCERPT_LENGTH = 280;

export class FeedError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ───────── Sicurezza: la funzione non deve poter raggiungere la rete interna (SSRF) ─────────
const BLOCKED_HOST = /(^|\.)(localhost|local|internal|localdomain|home|lan|corp|intranet)$/i;

function isPrivateIPv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local, metadati cloud
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** URL http/https pubblico, senza credenziali e su porte standard; altrimenti lancia FeedError('unsafe_url'). */
export function assertSafeUrl(input) {
  let u;
  try {
    u = new URL(String(input).trim());
  } catch {
    throw new FeedError('bad_request', 'Indirizzo non valido.', 400);
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw new FeedError('unsafe_url', 'Sono ammessi solo indirizzi http e https.', 400);
  }
  if (u.username || u.password) {
    throw new FeedError(
      'unsafe_url',
      'Indirizzi con nome utente o password non sono ammessi.',
      400,
    );
  }
  if (u.port && !['80', '443'].includes(u.port)) {
    throw new FeedError('unsafe_url', 'Porta non ammessa.', 400);
  }
  const host = u.hostname;
  if (host.startsWith('[') || host.includes(':')) {
    throw new FeedError('unsafe_url', 'Indirizzi IPv6 diretti non sono ammessi.', 400);
  }
  if (isPrivateIPv4(host) || BLOCKED_HOST.test(host) || !host.includes('.')) {
    throw new FeedError('unsafe_url', 'Indirizzo non raggiungibile da qui.', 400);
  }
  return u;
}

// ───────── Scaricamento con limiti ─────────
const ACCEPT =
  'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5';

function decodeBytes(bytes, contentType) {
  let label = /charset=["']?([\w-]+)/i.exec(contentType ?? '')?.[1];
  if (!label) {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
    label =
      /<\?xml[^>]*encoding=["']([\w-]+)/i.exec(head)?.[1] ??
      /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  }
  try {
    return new TextDecoder(label || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** @returns {{text:string, finalUrl:string, contentType:string}} */
export async function fetchLimited(
  url,
  { fetchFn, timeoutMs = 8000, maxBytes = 2_000_000, maxRedirects = 3 },
) {
  let current = assertSafeUrl(url);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    let res;
    try {
      res = await fetchFn(current.href, {
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: ACCEPT, 'user-agent': 'InteractiveHanzi-FeedReader/1.0' },
      });
    } catch (e) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
        throw new FeedError('timeout', 'Il sito non ha risposto in tempo.', 504);
      }
      throw new FeedError('fetch_failed', 'Non riesco a contattare il sito.', 502);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = assertSafeUrl(new URL(res.headers.get('location'), current).href); // ogni salto è ricontrollato
      continue;
    }
    if (!res.ok)
      throw new FeedError('upstream_status', `Il sito ha risposto con errore ${res.status}.`, 502);
    const chunks = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new FeedError('too_large', 'La risposta è troppo grande.', 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) (bytes.set(c, off), (off += c.length));
    const contentType = res.headers.get('content-type') ?? '';
    return { text: decodeBytes(bytes, contentType), finalUrl: current.href, contentType };
  }
  throw new FeedError('fetch_failed', 'Troppi reindirizzamenti.', 502);
}

// ───────── Testo ─────────
const NAMED = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  mdash: '—',
  ndash: '–',
  middot: '·',
};

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try {
        return String.fromCodePoint(code);
      } catch {
        return m;
      }
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** HTML → testo semplice (script/stile esclusi, spazi compattati). */
export function htmlToText(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(
        /<\/?(p|div|li|ul|ol|h[1-6]|br|tr|td|th|table|section|article|blockquote|figure|figcaption)\b[^>]*>/gi,
        ' ',
      )
      .replace(/<[^>]*>/g, ''), // tag in linea (b, a, span…): nessuno spazio, il cinese non ne ha
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/** Estratto di al massimo `max` caratteri (per punti di codice, il cinese non ha spazi). */
export function toExcerpt(text, max = EXCERPT_LENGTH) {
  const chars = [
    ...String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
  ];
  if (chars.length <= max) return chars.join('');
  const cut = chars.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.join('').replace(/[\s,;:.、，；：。]+$/, '')}…`;
}

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|ref|spm|from)$/i;
/** Forma canonica per evitare doppioni: minuscole nell'host, niente #frammento, niente parametri di tracciamento. */
export function canonicalUrl(input) {
  try {
    const u = new URL(input);
    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
    return u.href;
  } catch {
    return null;
  }
}

export function normalizeLanguage(lang) {
  const l = String(lang ?? '')
    .trim()
    .toLowerCase()
    .replace('_', '-');
  if (!l) return null;
  if (/^zh(-(cn|sg|hans))?$/.test(l)) return 'zh-Hans';
  if (/^zh-(tw|hk|mo|hant)/.test(l)) return 'zh-Hant';
  return l;
}

// ───────── Categorie ─────────
const VIDEO_HOSTS =
  /(^|\.)(youtube\.com|youtu\.be|bilibili\.com|vimeo\.com|youku\.com|iqiyi\.com|v\.qq\.com)$/i;
const MUSIC_HOSTS =
  /(^|\.)(spotify\.com|music\.163\.com|y\.qq\.com|soundcloud\.com|bandcamp\.com|music\.apple\.com|kugou\.com)$/i;
const BLOG_HOSTS =
  /(^|\.)(medium\.com|wordpress\.com|blogspot\.com|substack\.com|blog\.[a-z0-9-]+\.[a-z]+|zhihu\.com|jianshu\.com)$/i;

/**
 * Tipologia: se l'utente ha dichiarato il tipo della fonte, vale quello; altrimenti si deduce da allegati e indirizzo.
 * @returns {'video'|'music'|'news'|'text'|'blog'|'other'}
 */
export function categorize({ url, declared, enclosureType, hint }) {
  if (declared && TYPES.includes(declared) && declared !== 'other') return declared;
  if (hint && TYPES.includes(hint) && hint !== 'other') return hint;
  if (/^video\//i.test(enclosureType ?? '')) return 'video';
  if (/^audio\//i.test(enclosureType ?? '')) return 'music';
  try {
    const u = new URL(url);
    if (VIDEO_HOSTS.test(u.hostname)) return 'video';
    if (MUSIC_HOSTS.test(u.hostname)) return 'music';
    if (BLOG_HOSTS.test(u.hostname) || /\/(blog|posts?)\//i.test(u.pathname)) return 'blog';
    if (/(^|\.)(news|xinwen)\.|\/(news|xinwen|world|china)\b/i.test(u.hostname + u.pathname))
      return 'news';
  } catch {
    /* indirizzo non valido: altro */
  }
  return 'other';
}

// ───────── Normalizzazione di RSS 2.0, RSS 1.0 (RDF) e Atom ─────────
const ARRAY_TAGS = new Set([
  'item',
  'entry',
  'link',
  'category',
  'enclosure',
  'media:content',
  'media:thumbnail',
  'atom:link',
]);

export function createXmlParser(XMLParser) {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    trimValues: true,
    parseTagValue: false,
    parseAttributeValue: false,
    processEntities: true,
    isArray: (name) => ARRAY_TAGS.has(name),
  });
}

const str = (v) => {
  if (v == null) return '';
  if (Array.isArray(v)) return str(v[0]);
  if (typeof v === 'object') return str(v['#text'] ?? '');
  return String(v);
};
const first = (...vals) => vals.map(str).find((s) => s.trim()) ?? '';

function atomLink(links) {
  const list = (Array.isArray(links) ? links : [links]).filter(Boolean);
  const alt = list.find((l) => (l['@_rel'] ?? 'alternate') === 'alternate') ?? list[0];
  return typeof alt === 'string' ? alt : (alt?.['@_href'] ?? '');
}

function resolveUrl(href, base) {
  if (!href) return '';
  try {
    return new URL(href, base).href;
  } catch {
    return '';
  }
}

function isoDate(...vals) {
  for (const v of vals) {
    const s = str(v).trim();
    if (!s) continue;
    const t = Date.parse(s);
    if (!Number.isNaN(t)) return new Date(t).toISOString();
  }
  return null;
}

// ───────── Immagine di anteprima (solo l'indirizzo: l'immagine non si scarica né si conserva) ─────────
const IMG_SKIP =
  /(?:logo|icon|avatar|sprite|pixel|tracking|spacer|blank|placeholder|badge|emoji|\/ads?\/|banner-ad)/i;
const IMG_EXT_SKIP = /\.(?:svg|gif)(?:[?#]|$)/i;

/** Indirizzo http(s) assoluto di un'immagine, o '' se non valido (data:, javascript:, vuoto…). */
export function imageUrl(href, base) {
  const u = resolveUrl(decodeEntities(String(href ?? '').trim()), base);
  return /^https?:\/\//i.test(u) && u.length <= 2000 ? u : '';
}

function tagAttr(tag, name) {
  return (
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
      .exec(tag)
      ?.slice(1)
      .find((v) => v != null) ?? ''
  );
}

/** Prima immagine «significativa» di un frammento HTML: non minuscola, non logo/icona/tracciamento, non SVG/GIF. */
export function firstBodyImage(html, base) {
  for (const m of String(html ?? '').matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = tagAttr(tag, 'data-src') || tagAttr(tag, 'data-original') || tagAttr(tag, 'src');
    const url = imageUrl(src, base);
    if (!url || IMG_SKIP.test(url) || IMG_EXT_SKIP.test(url)) continue;
    const w = Number(tagAttr(tag, 'width'));
    const h = Number(tagAttr(tag, 'height'));
    if ((w && w < 120) || (h && h < 80)) continue;
    if (IMG_SKIP.test(`${tagAttr(tag, 'class')} ${tagAttr(tag, 'alt')}`)) continue;
    return url;
  }
  return '';
}

/**
 * Immagine di una pagina: og:image (poi secure_url), twitter:image, <link rel="image_src">, e infine la prima immagine
 * significativa del corpo (dentro <article> se c'è). '' se non c'è: l'app mostra il segnaposto.
 */
export function pickImage(html, pageUrl) {
  const head = String(html).slice(0, 300_000);
  for (const name of [
    'og:image',
    'og:image:secure_url',
    'og:image:url',
    'twitter:image',
    'twitter:image:src',
  ]) {
    const url = imageUrl(metaContent(head, name), pageUrl);
    if (url) return url;
  }
  const link = /<link\b[^>]*rel=["']image_src["'][^>]*>/i.exec(head)?.[0];
  const fromLink = link ? imageUrl(tagAttr(link, 'href'), pageUrl) : '';
  if (fromLink) return fromLink;
  const body = String(html)
    .slice(0, 1_500_000)
    .replace(/<(script|style|noscript|template|nav|footer|aside|header)\b[\s\S]*?<\/\1>/gi, ' ');
  const region = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(body)?.[1] ?? body;
  return firstBodyImage(region, pageUrl);
}

/** Immagine di una voce RSS/Atom: media:thumbnail, media:content (image), enclosure image/*, poi la prima <img> del testo. */
export function itemImage(raw, base) {
  const thumbs = [raw['media:thumbnail']].flat().filter(Boolean);
  for (const t of thumbs) {
    const url = imageUrl(typeof t === 'string' ? t : t['@_url'], base);
    if (url) return url;
  }
  const media = [...(raw['media:content'] ?? []), ...(raw.enclosure ?? [])];
  for (const m of media) {
    const type = m['@_type'] ?? '';
    const medium = m['@_medium'] ?? '';
    if (/^image\//i.test(type) || medium === 'image') {
      const url = imageUrl(m['@_url'], base);
      if (url) return url;
    }
  }
  const group = raw['media:group'];
  if (group && typeof group === 'object' && !Array.isArray(group)) {
    const inner = itemImage(
      { ...group, 'media:content': [group['media:content']].flat().filter(Boolean) },
      base,
    );
    if (inner) return inner;
  }
  for (const field of [raw['content:encoded'], raw.description, raw.summary, raw.content]) {
    const text = str(field);
    const html = text.includes('&lt;img') ? decodeEntities(text) : text;
    const url = html.includes('<img') ? firstBodyImage(html, base) : '';
    if (url) return url;
  }
  return '';
}

function itemFrom(raw, { base, declared, feedLang, atom }) {
  const title = htmlToText(first(raw.title));
  const link = resolveUrl(
    atom
      ? atomLink(raw.link)
      : first(raw.link, raw.guid?.['@_isPermaLink'] === 'false' ? '' : raw.guid),
    base,
  );
  if (!title && !link) return null;
  const encl = (raw.enclosure ?? [])[0] ?? (raw['media:content'] ?? [])[0];
  const enclosureType = encl?.['@_type'] ?? (encl?.['@_medium'] ? `${encl['@_medium']}/*` : '');
  const enclosureUrl = encl?.['@_url'] ?? '';
  const body = first(raw.description, raw.summary, raw['content:encoded'], raw.content);
  const url = link || enclosureUrl;
  return {
    guid: first(raw.guid, raw.id) || url,
    title: title || url,
    url,
    canonical_url: canonicalUrl(url),
    excerpt: toExcerpt(htmlToText(body)),
    published_at: isoDate(raw.pubDate, raw['dc:date'], raw.published, raw.updated, raw.date),
    author: htmlToText(first(raw['dc:creator'], raw.author?.name, raw.author)) || null,
    language: normalizeLanguage(first(raw['dc:language'], raw['@_xml:lang'])) ?? feedLang,
    type: categorize({ url, declared: declared, enclosureType }),
    media: mediaFrom({
      av:
        enclosureUrl && /^(audio|video)\//i.test(enclosureType)
          ? { url: enclosureUrl, type: enclosureType }
          : null,
      image: itemImage(raw, base),
    }),
  };
}

const mediaFrom = ({ av, image }) =>
  av || image ? { ...(av ?? {}), ...(image ? { image } : {}) } : null;

/** Da XML già letto da fast-xml-parser a { feed, items }. Lancia FeedError('not_a_feed') se non è un feed. */
export function normalizeFeed(parsed, { feedUrl, declaredType } = {}) {
  const rss = parsed?.rss?.channel;
  const rdf = parsed?.['rdf:RDF'];
  const atom = parsed?.feed;
  let meta;
  let rawItems;
  let isAtom = false;
  if (rss) {
    const ch = Array.isArray(rss) ? rss[0] : rss;
    meta = { title: ch.title, link: ch.link, description: ch.description, language: ch.language };
    rawItems = ch.item ?? [];
  } else if (rdf) {
    const ch = Array.isArray(rdf.channel) ? rdf.channel[0] : rdf.channel;
    meta = {
      title: ch?.title,
      link: ch?.link,
      description: ch?.description,
      language: ch?.['dc:language'],
    };
    rawItems = rdf.item ?? [];
  } else if (atom) {
    isAtom = true;
    meta = {
      title: atom.title,
      link: atomLink(atom.link),
      description: atom.subtitle,
      language: atom['@_xml:lang'],
    };
    rawItems = atom.entry ?? [];
  } else {
    throw new FeedError('not_a_feed', 'L’indirizzo non è un feed RSS o Atom.', 422);
  }
  const linkOf = (l) => (Array.isArray(l) ? atomLink(l) || str(l) : str(l));
  const siteLink = resolveUrl(linkOf(meta.link), feedUrl);
  const feedLang = normalizeLanguage(str(meta.language));
  const seen = new Set();
  const items = [];
  for (const raw of rawItems) {
    const it = itemFrom(raw, {
      base: siteLink || feedUrl,
      declared: declaredType,
      feedLang,
      atom: isAtom,
    });
    if (!it) continue;
    const key = it.canonical_url ?? it.guid;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(it);
  }
  // Più recenti prima; senza data resta l'ordine del feed.
  const dated = items.map((it, i) => ({ it, i }));
  dated.sort((a, b) => {
    const ta = a.it.published_at ? Date.parse(a.it.published_at) : null;
    const tb = b.it.published_at ? Date.parse(b.it.published_at) : null;
    if (ta !== null && tb !== null) return tb - ta || a.i - b.i;
    return a.i - b.i;
  });
  return {
    feed: {
      title: htmlToText(str(meta.title)) || feedUrl,
      link: siteLink || null,
      description: toExcerpt(htmlToText(str(meta.description))),
      language: feedLang,
    },
    items: dated.map((d) => d.it).slice(0, MAX_ITEMS),
  };
}

export function looksLikeFeed(text) {
  return /<(rss|feed|rdf:RDF)[\s>]/i.test(String(text).slice(0, 4000));
}

// ───────── Pagina web (link manuale): titolo ed estratto, mai il testo completo ─────────
function metaContent(html, ...names) {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]*>|<meta[^>]+content=[^>]*(?:property|name)=["']${name}["'][^>]*>`,
      'i',
    );
    const tag = re.exec(html)?.[0];
    const content = tag && /content=("([^"]*)"|'([^']*)')/i.exec(tag);
    if (content) return htmlToText(content[2] ?? content[3] ?? '');
  }
  return '';
}

export function extractPage(html, pageUrl) {
  const head = String(html).slice(0, 300_000);
  const title =
    metaContent(head, 'og:title', 'twitter:title') ||
    htmlToText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? '');
  let description = metaContent(head, 'og:description', 'twitter:description', 'description');
  if (!description) {
    const paragraphs = [...head.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => htmlToText(m[1]));
    description = paragraphs.find((p) => [...p].length >= 40) ?? '';
  }
  const canonicalHref =
    /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i.exec(head)?.[1] ??
    /<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i.exec(head)?.[1] ??
    metaContent(head, 'og:url');
  const ogType = metaContent(head, 'og:type').toLowerCase();
  const hint = /^video/.test(ogType)
    ? 'video'
    : /^music|audio/.test(ogType)
      ? 'music'
      : /^article/.test(ogType)
        ? 'news'
        : null;
  const feeds = [...head.matchAll(/<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/gi)]
    .map((m) => ({
      url: resolveUrl(/href=["']([^"']+)["']/i.exec(m[0])?.[1] ?? '', pageUrl),
      title: htmlToText(/title=["']([^"']*)["']/i.exec(m[0])?.[1] ?? ''),
    }))
    .filter((f) => f.url);
  const url = canonicalHref ? resolveUrl(canonicalHref, pageUrl) : pageUrl;
  return {
    title: title || pageUrl,
    excerpt: toExcerpt(description),
    image: pickImage(html, pageUrl) || null,
    url: pageUrl,
    canonical_url: canonicalUrl(url) ?? canonicalUrl(pageUrl),
    site: metaContent(head, 'og:site_name') || new URL(pageUrl).hostname.replace(/^www\./, ''),
    language: normalizeLanguage(
      /<html[^>]+lang=["']([^"']+)["']/i.exec(head)?.[1] ?? metaContent(head, 'og:locale'),
    ),
    type: categorize({ url: pageUrl, hint }),
    feeds,
  };
}

// ───────── Gestore HTTP (usato da Deno.serve e dai test) ─────────
// Origini sempre ammesse, anche se il segreto ALLOWED_ORIGINS manca o è incompleto: l'app pubblicata su GitHub Pages,
// l'app Android (Capacitor serve la WebView da https://localhost) e il server di sviluppo locale.
export const DEFAULT_ORIGINS = [
  'https://andruscoli31-sudo.github.io',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:8080',
];

/** Valore di ALLOWED_ORIGINS ("a, b/") → elenco senza doppioni, con le origini predefinite. */
export function parseAllowedOrigins(raw) {
  const extra = String(raw ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return [...new Set([...DEFAULT_ORIGINS, ...extra])];
}

/** Chiave pubblica della richiesta: intestazione `apikey` o `Authorization: Bearer`. */
export function requestKey(req) {
  return (
    req.headers.get('apikey') ??
    /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ??
    null
  );
}

// ───────── Testo dell'articolo (lettura nell'app, rettifica FASE 2) ─────────
export const ARTICLE_MAX_CHARS = 8000;
export const ARTICLE_MAX_PARAGRAPHS = 80;
const HAN = /[㐀-鿿豈-﫿]/;

/** Il sito vieta archiviazione o anteprime: non si riproduce il testo (si resta su estratto e link). */
export function robotsForbidsText(html) {
  const head = String(html).slice(0, 300_000);
  const rules = ['robots', 'googlebot', 'bingbot']
    .map((n) => metaContent(head, n))
    .join(',')
    .toLowerCase();
  return /\b(noarchive|nosnippet|none)\b|max-snippet:\s*0\b/.test(rules);
}

/**
 * Paragrafi di testo di una pagina: dentro <article> (o <main>, o tutta la pagina), senza menu, piè di pagina,
 * barre laterali e moduli. Solo paragrafi con caratteri cinesi; al massimo ARTICLE_MAX_CHARS caratteri.
 * @returns {{paragraphs:string[], truncated:boolean}}
 */
export function extractArticleText(html) {
  let body = String(html).slice(0, 1_500_000);
  body = body.replace(
    /<(script|style|noscript|template|svg|form|nav|footer|aside|header)\b[\s\S]*?<\/\1>/gi,
    ' ',
  );
  const region =
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(body)?.[1] ??
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(body)?.[1] ??
    body;
  const paragraphs = [];
  let total = 0;
  let truncated = false;
  for (const m of region.matchAll(/<(p|h2|h3|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const text = htmlToText(m[2]);
    if (!HAN.test(text) || [...text].length < 4) continue;
    if (
      paragraphs.length >= ARTICLE_MAX_PARAGRAPHS ||
      total + [...text].length > ARTICLE_MAX_CHARS
    ) {
      truncated = true;
      break;
    }
    paragraphs.push(text);
    total += [...text].length;
  }
  return { paragraphs, truncated };
}

/** @returns {{article:object|null, reason?:'not_allowed'|'no_text'}} */
export function extractArticle(html, pageUrl) {
  const meta = extractPage(html, pageUrl);
  const base = {
    title: meta.title,
    site: meta.site,
    language: meta.language,
    image: meta.image,
    url: meta.url,
    canonical_url: meta.canonical_url,
  };
  if (robotsForbidsText(html)) return { article: null, reason: 'not_allowed', ...base };
  const { paragraphs, truncated } = extractArticleText(html);
  if (!paragraphs.length) return { article: null, reason: 'no_text', ...base };
  return { article: { paragraphs, truncated }, ...base };
}

export function corsHeaders(req, allowed) {
  const origin = req.headers.get('origin');
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'GET, OPTIONS',
    vary: 'Origin',
  };
}

export const json = (body, status, headers) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });

/**
 * GET ?url=<indirizzo>&mode=feed|page|article[&type=<tipologia dichiarata>]
 * @param deps { fetchFn, XMLParser, allowedOrigins:string[], now?, cache?:Map, cacheTtlMs?, requireKey?:string }
 */
export async function handleRequest(req, deps) {
  const cors = corsHeaders(req, deps.allowedOrigins ?? []);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET')
    return json({ ok: false, error: 'method', message: 'Metodo non ammesso.' }, 405, cors);
  try {
    if (deps.requireKey && requestKey(req) !== deps.requireKey)
      throw new FeedError('unauthorized', 'Richiesta non autorizzata.', 401);
    const params = new URL(req.url).searchParams;
    const target = params.get('url');
    const mode = params.get('mode') ?? 'feed';
    const declared = params.get('type');
    if (!target) throw new FeedError('bad_request', 'Manca l’indirizzo.', 400);
    if (!['feed', 'page', 'article'].includes(mode))
      throw new FeedError('bad_request', 'Modalità non valida.', 400);
    if (declared && !TYPES.includes(declared))
      throw new FeedError('bad_request', 'Tipologia non valida.', 400);

    const now = deps.now?.() ?? Date.now();
    const ttl = deps.cacheTtlMs ?? 300_000;
    const key = `${mode}|${declared ?? ''}|${canonicalUrl(target) ?? target}`;
    const hit = deps.cache?.get(key);
    if (hit && now - hit.at < ttl) {
      return json(hit.body, 200, {
        ...cors,
        'cache-control': 'public, max-age=300',
        'x-cache': 'HIT',
      });
    }

    const { text, finalUrl } = await fetchLimited(target, deps);
    let body;
    if (mode === 'feed') {
      if (!looksLikeFeed(text)) {
        const feeds = extractPage(text, finalUrl).feeds;
        throw Object.assign(
          new FeedError('not_a_feed', 'L’indirizzo non è un feed RSS o Atom.', 422),
          { feeds },
        );
      }
      const parsed = createXmlParser(deps.XMLParser).parse(text);
      body = {
        ok: true,
        kind: 'feed',
        fetched_at: new Date(now).toISOString(),
        ...normalizeFeed(parsed, { feedUrl: finalUrl, declaredType: declared }),
      };
    } else if (mode === 'article') {
      body = {
        ok: true,
        kind: 'article',
        fetched_at: new Date(now).toISOString(),
        ...extractArticle(text, finalUrl),
      };
    } else {
      body = {
        ok: true,
        kind: 'page',
        fetched_at: new Date(now).toISOString(),
        page: extractPage(text, finalUrl),
      };
      if (declared) body.page.type = declared;
    }
    deps.cache?.set(key, { at: now, body });
    return json(body, 200, { ...cors, 'cache-control': 'public, max-age=300', 'x-cache': 'MISS' });
  } catch (e) {
    if (e instanceof FeedError) {
      return json({ ok: false, error: e.code, message: e.message, feeds: e.feeds }, e.status, cors);
    }
    return json({ ok: false, error: 'internal', message: 'Errore imprevisto.' }, 500, cors);
  }
}
