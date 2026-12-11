// Logica pura del Feed a colonne (FASE 2): card, mescolamento di nuovi e salvati, filtri, ordinamento, pagine,
// distribuzione nelle colonne e memoria dello scorrimento. Nessun DOM. Test: tests/feed-view.test.js.
// Nessuna entità nuova: usa solo i campi già presenti in `contents` (feed) e nei salvataggi (repo).
import { TYPES } from './store.js';
import { videoIdFromUrl, contentIdFor } from '../youtube/content.js';
import { knownThumb, youtubeThumb } from './thumbs.js';

export const PAGE_SIZE = 12;
export const COLUMNS_FROM = 1100; // tre colonne dal tablet in orizzontale (come il rail)

/** Due colonne su telefono e tablet verticale, tre dal tablet orizzontale. */
export const columnsFor = (width) => (width >= COLUMNS_FROM ? 3 : 2);

const KEY = /^[A-Za-z0-9_-]{1,64}$/;
const when = (c) => c.date ?? 0;
const norm = (u) =>
  String(u ?? '')
    .replace(/#.*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();

/**
 * Rotta con cui si apre una card DENTRO l'app:
 * video YouTube → lettore (`#leggi/yt-<id>`); contenuto salvato apribile → lettore; altrimenti dettaglio (`#contenuto/<id>`).
 */
export function routeFor(card) {
  const vid = videoIdFromUrl(card.url);
  if (vid) return `#leggi/${contentIdFor(vid)}`;
  if (card.readerKey && KEY.test(card.readerKey)) return `#leggi/${card.readerKey}`;
  return `#contenuto/${card.id}`;
}

/** File audio offerto dalla fonte (enclosure), se c'è: solo allora il dettaglio mostra un lettore. */
export const audioUrlOf = (media) =>
  media?.url &&
  (/^audio\//.test(media.type ?? '') || /\.(mp3|m4a|ogg|opus|wav)(\?|$)/i.test(media.url))
    ? media.url
    : null;

/** Card di un elemento nuovo (da una fonte). */
export function cardFromItem(item, source = null) {
  const card = {
    id: item.id,
    kind: 'item',
    saved: false,
    savedCount: 0,
    type: TYPES.includes(item.type) ? item.type : 'other',
    title: item.title ?? '',
    excerpt: item.excerpt ?? '',
    url: item.url ?? null,
    language: item.language ?? 'zh-Hans',
    source: source?.title ?? '',
    sourceId: item.source_id ?? null,
    date: Date.parse(item.published_at ?? '') || item.added_at || 0,
    thumb: knownThumb(item),
    mediaUrl: audioUrlOf(item.media),
    readerKey: null,
  };
  card.route = routeFor(card);
  return card;
}

/** Card di un contenuto salvato (da `savedContents`, src/search/saved.js). */
export function cardFromSaved(c) {
  const card = {
    id: `s-${String(c.id).replace(/[^A-Za-z0-9_-]/g, '_')}`.slice(0, 64), // sempre valido nella rotta #contenuto/<id>
    kind: 'saved',
    saved: true,
    savedCount: c.saves,
    type: TYPES.includes(c.type) ? c.type : 'other',
    title: c.title || c.source_key || '',
    excerpt: '',
    url: c.url ?? null,
    language: 'zh-Hans',
    source: 'Salvati',
    sourceId: null,
    date: c.last_saved_at ?? 0,
    thumb:
      knownThumb({ url: c.url }) ??
      (c.source_key?.startsWith('yt-') ? youtubeThumb(c.source_key.slice(3)) : null),
    readerKey: c.source_key ?? null,
  };
  card.route = routeFor(card);
  return card;
}

/**
 * Mescola nuovi e salvati in un solo elenco, dal più recente. Un contenuto salvato che è anche un elemento del Feed
 * (stesso indirizzo, o stessa chiave del lettore) non compare due volte: la card del Feed prende il marchio «salvato».
 * Solo gli elementi di fonti attive.
 */
export function buildCards({ items = [], sources = [], saved = [] }) {
  const bySource = new Map(sources.map((s) => [s.id, s]));
  const enabled = new Set(sources.filter((s) => s.enabled).map((s) => s.id));
  const cards = items
    .filter((i) => enabled.has(i.source_id))
    .map((i) => cardFromItem(i, bySource.get(i.source_id)));
  const byUrl = new Map();
  for (const c of cards) {
    for (const u of [c.url, ...(c.url && videoIdFromUrl(c.url) ? [] : [])])
      if (u) byUrl.set(norm(u), c);
    const vid = videoIdFromUrl(c.url);
    if (vid) byUrl.set(`yt:${vid}`, c);
  }
  for (const s of saved) {
    const match =
      (s.url && byUrl.get(norm(s.url))) ||
      (s.source_key?.startsWith('yt-') && byUrl.get(`yt:${s.source_key.slice(3)}`)) ||
      null;
    if (match) {
      match.saved = true;
      match.savedCount += s.saves;
      match.date = Math.max(match.date, 0);
    } else cards.push(cardFromSaved(s));
  }
  return cards.sort((a, b) => when(b) - when(a) || a.id.localeCompare(b.id));
}

/** Filtri: tipologia, fonte, «Solo salvati»; `visibleTypes` = Impostazioni › Contenuti (null = tutte). */
export function filterCards(
  cards,
  { type = null, sourceId = null, onlySaved = false } = {},
  visibleTypes = null,
) {
  return cards.filter(
    (c) =>
      (!type || c.type === type) &&
      (!visibleTypes || visibleTypes.includes(c.type)) &&
      (!sourceId || c.sourceId === sourceId) &&
      (!onlySaved || c.saved),
  );
}

/** Conteggi per tipologia (con fonte e «Solo salvati» già applicati, per i contatori dei filtri). */
export function countByType(
  cards,
  { sourceId = null, onlySaved = false } = {},
  visibleTypes = null,
) {
  const base = filterCards(cards, { sourceId, onlySaved }, visibleTypes);
  const counts = { all: base.length };
  for (const t of TYPES) counts[t] = base.filter((c) => c.type === t).length;
  counts.saved = filterCards(cards, { sourceId }, visibleTypes).filter((c) => c.saved).length;
  return counts;
}

/** Scorrimento a pagine: `page` pagine da `size` elementi, sempre dall'inizio (le pagine si accumulano). */
export function paginate(cards, page = 1, size = PAGE_SIZE) {
  const n = Math.max(1, Math.floor(page)) * size;
  return { visible: cards.slice(0, n), hasMore: cards.length > n, total: cards.length, page };
}

// Altezza stimata (in unità di larghezza colonna) per bilanciare le colonne senza misurare il DOM.
const hash = (s) => [...String(s)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
const RATIOS = ['wide', 'square', 'tall'];
const RATIO_H = { wide: 0.62, square: 0.9, tall: 1.2 };
/** Proporzione della miniatura: stabile per card (stessa card, stessa forma), varia come in una bacheca. */
export const thumbRatio = (card) =>
  card.type === 'video' || card.type === 'music' ? 'wide' : RATIOS[hash(card.id) % RATIOS.length];
export function estimateHeight(card) {
  const lines = Math.ceil((card.title?.length ?? 0) / 8) + (card.excerpt ? 0 : 0);
  return RATIO_H[thumbRatio(card)] + 0.25 + Math.min(lines, 4) * 0.12 + 0.3;
}

/** Distribuisce le card in `n` colonne: ogni card va nella colonna più bassa (a parità, la prima). Mantiene l'ordine. */
export function distribute(cards, n) {
  const cols = Array.from({ length: Math.max(1, n) }, () => ({ h: 0, cards: [] }));
  for (const c of cards) {
    const col = cols.reduce((m, x) => (x.h < m.h ? x : m), cols[0]);
    col.cards.push(c);
    col.h += estimateHeight(c);
  }
  return cols.map((c) => c.cards);
}

/**
 * Memoria dello scorrimento per vista: si salva uscendo, si ripristina tornando (ritorno dal dettaglio nella stessa posizione).
 * `get`/`set` leggono e scrivono la posizione reale (pagina o pannello).
 */
export function createScrollMemory({ get, set }) {
  const saved = new Map();
  return {
    save(key) {
      saved.set(key, get());
    },
    restore(key) {
      const y = saved.get(key);
      set(y ?? 0);
      return y ?? 0;
    },
    peek: (key) => saved.get(key) ?? null,
  };
}
