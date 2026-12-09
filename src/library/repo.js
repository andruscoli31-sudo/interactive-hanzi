// Archivio locale dei salvataggi (nel dispositivo) con le STESSE entità dello schema condiviso
// (docs/schema.md): content, lexical_item, occurrence, save. I nomi dei campi sono quelli delle colonne,
// così la sincronizzazione con Supabase (PARTE 7/10) è una copia 1:1. Logica testata in tests/library.test.js.
import { pinyinKey } from '../lexicon/annotate.js';

export const LIBRARY_KEY = 'ih.library';

const empty = () => ({
  contents: [],
  lexical_items: [],
  occurrences: [],
  saves: [],
  collections: [],
  collection_contents: [],
  collection_lexical_items: [],
  drafts: [],
});

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Archivio su `storage` (localStorage o simile). Se la scrittura fallisce lo stato resta in memoria. */
export function createRepo(storage) {
  let data = empty();
  try {
    const raw = storage?.getItem(LIBRARY_KEY);
    if (raw) data = { ...empty(), ...JSON.parse(raw) };
  } catch {
    data = empty(); // JSON corrotto: si riparte da vuoto senza lanciare errori
  }
  return {
    data,
    /** Scrive su storage; restituisce false se non è riuscito (es. quota piena, modalità privata). */
    commit() {
      try {
        storage?.setItem(LIBRARY_KEY, JSON.stringify(data));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export const stamp = (now) => ({
  id: newId(),
  created_at: now,
  updated_at: now,
  version: 1,
  deleted_at: null,
});

/** Parola già salvata ("Add to Hanzi")? Chiave: caratteri + lettura. */
export function findSavedWord(repo, characters, syllables) {
  const key = pinyinKey(syllables);
  const item = repo.data.lexical_items.find(
    (i) => !i.deleted_at && i.characters === characters && i.pinyin_key === key,
  );
  if (!item) return null;
  return repo.data.saves.find(
    (s) => !s.deleted_at && s.kind === 'word' && s.lexical_item_id === item.id,
  )
    ? item
    : null;
}

/** Contenuto di origine (chiave: id stabile della sorgente, es. 'demo' o l'URL canonico). Lo crea se manca. */
export function ensureContent(repo, content, now = Date.now()) {
  const d = repo.data;
  let c = d.contents.find((x) => !x.deleted_at && x.source_key === content.id);
  if (!c) {
    c = {
      ...stamp(now),
      source_key: content.id,
      type: content.type ?? 'other',
      title: content.title ?? '',
      url: content.url ?? null,
    };
    d.contents.push(c);
  }
  return c;
}

/** Parola (chiave: caratteri + lettura: 行 háng ≠ 行 xíng). La crea se manca. */
export function ensureWord(repo, { characters, syllables, meaning }, now = Date.now()) {
  if (!characters || !syllables?.length) throw new Error('Parola o pinyin mancanti');
  const d = repo.data;
  const key = pinyinKey(syllables);
  let item = d.lexical_items.find(
    (i) => !i.deleted_at && i.characters === characters && i.pinyin_key === key,
  );
  if (!item) {
    item = {
      ...stamp(now),
      characters,
      pinyin: syllables.join(''),
      pinyin_key: key,
      meaning: meaning ?? null,
      notes: null,
    };
    d.lexical_items.push(item);
  } else if (!item.meaning && meaning) {
    item.meaning = meaning;
    item.updated_at = now;
    item.version += 1;
  }
  return item;
}

/** Occorrenza (chiave: parola + contenuto + segmento + istante). @returns {{occ, isNew}} */
export function ensureOccurrence(repo, item, c, input, now = Date.now()) {
  const d = repo.data;
  const ts = input.timestamp_ms ?? null;
  let occ = d.occurrences.find(
    (o) =>
      !o.deleted_at &&
      o.lexical_item_id === item.id &&
      o.content_id === c.id &&
      (o.segment_ref ?? null) === (input.segment_ref ?? null) &&
      (o.timestamp_ms ?? null) === ts,
  );
  const isNew = !occ;
  if (!occ) {
    occ = {
      ...stamp(now),
      lexical_item_id: item.id,
      content_id: c.id,
      segment_ref: input.segment_ref ?? null,
      sentence: input.sentence ?? '',
      timestamp_ms: ts,
      context: input.translation || null,
    };
    d.occurrences.push(occ);
  }
  return { occ, isNew };
}

/**
 * Salva una parola con il suo contesto. Il contesto non si perde mai e non si duplica.
 * @param input { characters, syllables, meaning, sentence, translation, content:{id,type,title,url}, timestamp_ms, segment_ref }
 * @returns {{status:'saved'|'new-context'|'duplicate', persisted:boolean, item, occurrence}}
 */
export function saveWord(repo, input, now = Date.now()) {
  if (!input.characters || !input.syllables?.length) throw new Error('Parola o pinyin mancanti');
  const d = repo.data;
  const c = ensureContent(repo, input.content, now);
  const item = ensureWord(repo, input, now);
  const { occ, isNew: occurrenceIsNew } = ensureOccurrence(repo, item, c, input, now);

  // Salvataggio della parola (uno solo per parola: l'azione è idempotente)
  let save = d.saves.find(
    (s) => !s.deleted_at && s.kind === 'word' && s.lexical_item_id === item.id,
  );
  const wasSaved = Boolean(save);
  if (!save) {
    save = {
      ...stamp(now),
      kind: 'word',
      lexical_item_id: item.id,
      occurrence_id: occ.id,
      content_id: c.id,
      sentence: occ.sentence,
      timestamp_ms: occ.timestamp_ms,
      segment_ref: occ.segment_ref,
      translation: occ.context,
      note: null,
    };
    d.saves.push(save);
  }

  const status = !wasSaved ? 'saved' : occurrenceIsNew ? 'new-context' : 'duplicate';
  const persisted = status === 'duplicate' ? true : repo.commit();
  return { status, persisted, item, occurrence: occ };
}

/** Frase già salvata? Chiave: contenuto + segmento + istante + testo. */
export function findSavedSentence(repo, input) {
  const c = repo.data.contents.find((x) => !x.deleted_at && x.source_key === input.content.id);
  if (!c) return null;
  return (
    repo.data.saves.find(
      (s) =>
        !s.deleted_at &&
        s.kind === 'sentence' &&
        s.content_id === c.id &&
        (s.segment_ref ?? null) === (input.segment_ref ?? null) &&
        (s.timestamp_ms ?? null) === (input.timestamp_ms ?? null) &&
        s.sentence === input.sentence,
    ) ?? null
  );
}

/**
 * Salva una frase intera con fonte e momento. Idempotente.
 * @param input { sentence, translation, content:{id,type,title,url}, timestamp_ms, segment_ref }
 * @returns {{status:'saved'|'duplicate', persisted:boolean, save}}
 */
export function saveSentence(repo, input, now = Date.now()) {
  const sentence = String(input.sentence ?? '').trim();
  if (!sentence) throw new Error('Frase mancante');
  const c = ensureContent(repo, input.content, now);
  const existing = findSavedSentence(repo, { ...input, sentence });
  if (existing) return { status: 'duplicate', persisted: true, save: existing };
  const save = {
    ...stamp(now),
    kind: 'sentence',
    lexical_item_id: null,
    occurrence_id: null,
    content_id: c.id,
    sentence,
    timestamp_ms: input.timestamp_ms ?? null,
    segment_ref: input.segment_ref ?? null,
    translation: input.translation || null,
    note: null,
  };
  repo.data.saves.push(save);
  return { status: 'saved', persisted: repo.commit(), save };
}

/** Occorrenze di una parola salvata (contesti in cui l'ha incontrata). */
export const occurrencesOf = (repo, itemId) =>
  repo.data.occurrences.filter((o) => !o.deleted_at && o.lexical_item_id === itemId);
