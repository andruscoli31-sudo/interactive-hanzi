// Ricerca nei contenuti e nelle parole già salvati (scheda «Salvati» di Ricerca) e elenco dei contenuti salvati
// (usato anche dal Feed per mescolarli ai nuovi). Nessuna entità nuova: legge `contents`, `saves`, `lexical_items`.
import { savedRows, searchSaved, norm } from '../library/query.js';

const live = (x) => !x.deleted_at;
const KEY = /^[A-Za-z0-9_-]{1,64}$/;

/** Rotta del lettore per un contenuto salvato (la sua chiave stabile), o null se non apribile nel lettore. */
export const routeForContent = (content, ms = null) =>
  content?.source_key && KEY.test(content.source_key)
    ? `#leggi/${content.source_key}${ms != null ? `@${Math.round(ms)}` : ''}`
    : null;

/**
 * Contenuti con almeno un salvataggio (parola o frase), dal salvataggio più recente.
 * @returns {Array<{id, source_key, type, title, url, saves, words, sentences, last_saved_at, route}>}
 */
export function savedContents(repo) {
  const byId = new Map(repo.data.contents.filter(live).map((c) => [c.id, c]));
  const agg = new Map();
  for (const s of repo.data.saves.filter(live)) {
    const c = s.content_id ? byId.get(s.content_id) : null;
    if (!c) continue;
    const a = agg.get(c.id) ?? { saves: 0, words: 0, sentences: 0, last: 0 };
    a.saves++;
    if (s.kind === 'word') a.words++;
    else a.sentences++;
    a.last = Math.max(a.last, s.created_at ?? 0);
    agg.set(c.id, a);
  }
  return [...agg]
    .map(([id, a]) => {
      const c = byId.get(id);
      return {
        id: c.id,
        source_key: c.source_key,
        type: c.type ?? 'other',
        title: c.title ?? '',
        url: c.url ?? null,
        saves: a.saves,
        words: a.words,
        sentences: a.sentences,
        last_saved_at: a.last,
        route: routeForContent(c),
      };
    })
    .sort((x, y) => y.last_saved_at - x.last_saved_at);
}

/** Cerca in contenuti (titolo, tipologia) e salvataggi (caratteri, pinyin con/senza toni, significato, frase). */
export function searchSavedAll(repo, text) {
  const q = norm(text).trim();
  const contents = savedContents(repo).filter(
    (c) => !q || norm(`${c.title} ${c.type} ${c.source_key}`).includes(q),
  );
  const rows = q ? searchSaved(repo, { text }) : savedRows(repo);
  return {
    contents,
    words: rows.filter((r) => r.kind === 'word'),
    sentences: rows.filter((r) => r.kind === 'sentence'),
  };
}
