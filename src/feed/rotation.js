// Rotazione del Feed: ciò che l'utente ha già aperto non si ripropone subito. Logica pura (nessun DOM, nessuna data letta
// dall'orologio: `now` arriva dal chiamante), testata con date simulate in tests/feed-rotation.test.js.
//
// Regole:
//  1. in cima i contenuti mai aperti, in ordine di pubblicazione (più recenti per primi);
//  2. un contenuto aperto esce dal feed principale ed entra in «Recenti» (ordinato per ultima apertura);
//  3. un contenuto aperto non ricompare nel feed principale finché dura il periodo di raffreddamento (Impostazioni ›
//     Contenuti, valore predefinito 14 giorni); scaduto, torna IN CODA (dopo i mai aperti), il più lontano nel tempo per primo;
//  4. lo stesso contenuto in più fonti (stesso indirizzo o stesso video) condivide lo stato «aperto»: aprirlo da una fonte
//     lo toglie dal Feed per tutte le fonti. Il Feed continua a mostrare le copie non aperte come prima (una card per
//     fonte); «Recenti» ne mostra una sola (la più recente per pubblicazione).
// Nessuna entità nuova: lo stato «aperto» sta in un archivio locale (src/feed/opened.js), non nello schema condiviso.
import { videoIdFromUrl } from '../youtube/content.js';
import { DEFAULT_COOLDOWN_DAYS } from '../settings/settings.js';

export const DAY_MS = 86_400_000;
export { DEFAULT_COOLDOWN_DAYS, COOLDOWN_CHOICES } from '../settings/settings.js';

const normUrl = (u) =>
  String(u ?? '')
    .replace(/#.*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();

/**
 * Chiave stabile di un contenuto, uguale tra fonti diverse: video YouTube → `yt:<id>`; altrimenti l'indirizzo normalizzato
 * (senza `#…` e barra finale, minuscolo); un salvato senza indirizzo → la chiave del lettore; in ultimo l'id della card.
 */
export function openedKey(card) {
  const vid = videoIdFromUrl(card?.url) ?? (/^yt-(.+)$/.exec(card?.readerKey ?? '') ?? [])[1];
  if (vid) return `yt:${vid}`;
  if (card?.url) return `u:${normUrl(card.url)}`;
  if (card?.readerKey) return `k:${card.readerKey}`;
  return `id:${card?.id ?? ''}`;
}

const byDateDesc = (a, b) =>
  (b.date ?? 0) - (a.date ?? 0) || String(a.id).localeCompare(String(b.id));

/** Un contenuto aperto è «in raffreddamento» finché non sono passati `cooldownDays` giorni dall'ultima apertura. */
export function inCooldown(entry, now, cooldownDays = DEFAULT_COOLDOWN_DAYS) {
  if (!entry) return false;
  return now - entry.last_opened_at < Math.max(0, cooldownDays) * DAY_MS;
}

/**
 * Divide le card nel feed principale e in «Recenti».
 * @param cards   card già costruite (buildCards), in qualunque ordine
 * @param opened  `{ [chiave]: { last_opened_at } }` (archivio locale)
 * @param opts    `{ now, cooldownDays }`
 * @returns {{ main: object[], recent: object[] }}
 *   `main`: mai aperti (pubblicazione, dal più recente) poi i scaduti dal raffreddamento (apertura più lontana per primo).
 *   `recent`: tutti gli aperti (uno per contenuto), ultima apertura per prima; ogni card ha `openedAt` (ms) e, se è tornata nel feed, `resurfaced`.
 */
export function rotateCards(
  cards,
  opened = {},
  { now, cooldownDays = DEFAULT_COOLDOWN_DAYS } = {},
) {
  if (!Number.isFinite(now)) throw new TypeError('rotateCards: serve `now` (millisecondi).');
  const fresh = [];
  const returned = [];
  const recent = new Map(); // una sola card per contenuto
  for (const card of [...cards].sort(byDateDesc)) {
    const key = openedKey(card);
    const entry = opened[key];
    if (!entry) {
      fresh.push(card);
      continue;
    }
    const expired = !inCooldown(entry, now, cooldownDays);
    const marked = { ...card, openedAt: entry.last_opened_at, resurfaced: expired };
    if (!recent.has(key)) recent.set(key, marked);
    if (expired) returned.push(marked);
  }
  returned.sort((a, b) => a.openedAt - b.openedAt || String(a.id).localeCompare(String(b.id)));
  const recentList = [...recent.values()].sort(
    (a, b) => b.openedAt - a.openedAt || String(a.id).localeCompare(String(b.id)),
  );
  return { main: [...fresh, ...returned], recent: recentList };
}
