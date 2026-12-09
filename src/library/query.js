// Ricerca e filtri sui salvataggi (parole e frasi): testo, data, fonte, tipologia, genere.
// Ogni riga porta il suo contesto (frase, fonte, momento) e il collegamento per riaprirlo. Test: tests/query.test.js.

const live = (x) => !x.deleted_at;
export const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const DAY = 86_400_000;
/** 'YYYY-MM-DD' (giorno nel fuso locale) → ms di inizio giornata; null se non valido. */
export function dayStart(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Riga di elenco per ogni salvataggio, dal più recente. */
export function savedRows(repo) {
  const d = repo.data;
  const byId = (arr) => new Map(arr.filter(live).map((x) => [x.id, x]));
  const contents = byId(d.contents);
  const items = byId(d.lexical_items);
  const occs = byId(d.occurrences);
  return d.saves
    .filter(live)
    .map((s) => {
      const item = s.lexical_item_id ? items.get(s.lexical_item_id) : null;
      const occ = s.occurrence_id ? occs.get(s.occurrence_id) : null;
      const content = s.content_id ? (contents.get(s.content_id) ?? null) : null;
      return {
        id: s.id,
        kind: s.kind,
        saved_at: s.created_at,
        characters: item?.characters ?? null,
        pinyin: item?.pinyin ?? null,
        meaning: item?.meaning ?? null,
        item_id: item?.id ?? null,
        sentence: s.sentence ?? occ?.sentence ?? '',
        translation: s.translation ?? occ?.context ?? null,
        timestamp_ms: s.timestamp_ms ?? occ?.timestamp_ms ?? null,
        content,
        contexts: item
          ? d.occurrences.filter((o) => live(o) && o.lexical_item_id === item.id).length
          : 1,
      };
    })
    .sort((a, b) => b.saved_at - a.saved_at);
}

/**
 * Filtri: { text, from:'YYYY-MM-DD', to:'YYYY-MM-DD', source: source_key, type, kind:'word'|'sentence' }.
 * Il testo cerca in caratteri, pinyin (anche senza toni), significato, frase, traduzione e titolo della fonte.
 */
export function searchSaved(repo, f = {}) {
  const from = dayStart(f.from);
  const toStart = dayStart(f.to);
  const to = toStart == null ? null : toStart + DAY; // il giorno finale è incluso
  const q = norm(f.text).trim();
  return savedRows(repo).filter((r) => {
    if (f.kind && r.kind !== f.kind) return false;
    if (f.source && r.content?.source_key !== f.source) return false;
    if (f.type && r.content?.type !== f.type) return false;
    if (from != null && r.saved_at < from) return false;
    if (to != null && r.saved_at >= to) return false;
    if (q) {
      const hay = norm(
        [r.characters, r.pinyin, r.meaning, r.sentence, r.translation, r.content?.title].join(' '),
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Valori disponibili per i filtri Fonte e Tipologia (solo quelli presenti nei salvataggi). */
export function facets(repo) {
  const rows = savedRows(repo);
  const sources = new Map();
  const types = new Set();
  for (const r of rows) {
    if (!r.content) continue;
    sources.set(r.content.source_key, r.content.title || r.content.source_key);
    types.add(r.content.type);
  }
  return {
    sources: [...sources].map(([key, title]) => ({ key, title })),
    types: [...types].sort(),
  };
}

/** Collegamento per riaprire il contenuto al punto del salvataggio (rotta del lettore). */
export function reopenHash(row) {
  const key = row.content?.source_key;
  if (!key || !/^[A-Za-z0-9_-]{1,64}$/.test(key)) return null;
  return `#leggi/${key}${row.timestamp_ms != null ? `@${Math.round(row.timestamp_ms)}` : ''}`;
}
