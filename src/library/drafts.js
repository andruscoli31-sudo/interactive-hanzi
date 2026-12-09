// Bozze: area d'appoggio per parole, frasi e note. Modificabili e riordinabili; si possono aggiungere da
// qualsiasi punto dell'app (evento 'ih:add-draft'). Schema: tabella `drafts` (docs/schema.md). Test: tests/drafts.test.js.
import { stamp, ensureContent, ensureWord } from './repo.js';

export const DRAFT_KINDS = ['word', 'sentence', 'note'];
export const MAX_DRAFT_TEXT = 2000;
const live = (d) => !d.deleted_at;

const touch = (row, now) => {
  row.updated_at = now;
  row.version += 1;
};

/** Bozze in ordine di posizione. */
export function listDrafts(repo) {
  return repo.data.drafts.filter(live).sort((a, b) => a.position - b.position);
}

const renumber = (repo, now) => {
  listDrafts(repo).forEach((d, i) => {
    if (d.position !== i) {
      d.position = i;
      touch(d, now);
    }
  });
};

/**
 * @param input { kind:'word'|'sentence'|'note', text, characters, syllables, meaning, content:{id,type,title,url} }
 *   word: serve characters+syllables (la parola si registra come voce lessicale ma NON come salvataggio)
 *   sentence/note: serve text
 * @returns la bozza (aggiunta in fondo; una bozza identica già presente non si duplica)
 */
export function addDraft(repo, input, now = Date.now()) {
  if (!DRAFT_KINDS.includes(input.kind)) throw new Error('Tipo di bozza non valido');
  const text = String(input.text ?? '')
    .trim()
    .slice(0, MAX_DRAFT_TEXT);
  let lexicalId = null;
  if (input.kind === 'word') {
    lexicalId = ensureWord(repo, input, now).id;
  } else if (!text) {
    throw new Error(input.kind === 'note' ? 'Scrivi una nota' : 'Frase mancante');
  }
  const contentId = input.content ? ensureContent(repo, input.content, now).id : null;
  const dup = listDrafts(repo).find(
    (d) =>
      d.kind === input.kind &&
      d.lexical_item_id === lexicalId &&
      (d.content_id ?? null) === contentId &&
      (d.text ?? '') === (input.kind === 'word' ? text : text),
  );
  if (dup && input.kind !== 'note') return { draft: dup, duplicate: true };
  const draft = {
    ...stamp(now),
    kind: input.kind,
    lexical_item_id: lexicalId,
    occurrence_id: null,
    content_id: contentId,
    text: text || null,
    position: listDrafts(repo).length,
  };
  repo.data.drafts.push(draft);
  repo.commit();
  return { draft, duplicate: false };
}

/** Modifica il testo (sempre obbligatorio per le note). */
export function updateDraft(repo, id, text, now = Date.now()) {
  const d = repo.data.drafts.find((x) => live(x) && x.id === id);
  if (!d) return null;
  const clean = String(text ?? '')
    .trim()
    .slice(0, MAX_DRAFT_TEXT);
  if (d.kind !== 'word' && !clean) throw new Error('Il testo non può essere vuoto');
  d.text = clean || null;
  touch(d, now);
  repo.commit();
  return d;
}

export function removeDraft(repo, id, now = Date.now()) {
  const d = repo.data.drafts.find((x) => live(x) && x.id === id);
  if (!d) return false;
  d.deleted_at = now;
  touch(d, now);
  renumber(repo, now);
  repo.commit();
  return true;
}

/** Sposta di `delta` posizioni (−1 su, +1 giù). Ritorna la nuova posizione, o null se fermo. */
export function moveDraft(repo, id, delta, now = Date.now()) {
  const list = listDrafts(repo);
  const from = list.findIndex((d) => d.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return null;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  list.forEach((d, i) => {
    if (d.position !== i) {
      d.position = i;
      touch(d, now);
    }
  });
  repo.commit();
  return to;
}

/** Trasforma una bozza in elemento ordinato per la lista (con parola e fonte risolte). */
export function resolveDraft(repo, d) {
  const item = d.lexical_item_id
    ? (repo.data.lexical_items.find((i) => i.id === d.lexical_item_id) ?? null)
    : null;
  const content = d.content_id
    ? (repo.data.contents.find((c) => c.id === d.content_id) ?? null)
    : null;
  return { ...d, item, content };
}
