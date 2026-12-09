// Archivio locale dei salvataggi (nel dispositivo) con le STESSE entità dello schema condiviso
// (docs/schema.md): content, lexical_item, occurrence, save. I nomi dei campi sono quelli delle colonne,
// così la sincronizzazione con Supabase (PARTE 7/10) è una copia 1:1. Logica testata in tests/library.test.js.
import { pinyinKey } from '../lexicon/annotate.js';

export const LIBRARY_KEY = 'ih.library';

const empty = () => ({ contents: [], lexical_items: [], occurrences: [], saves: [] });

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

const stamp = (now) => ({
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

/**
 * Salva una parola con il suo contesto. Il contesto non si perde mai e non si duplica.
 * @param input { characters, syllables, meaning, sentence, translation, content:{id,type,title,url}, timestamp_ms, segment_ref }
 * @returns {{status:'saved'|'new-context'|'duplicate', persisted:boolean, item, occurrence}}
 */
export function saveWord(repo, input, now = Date.now()) {
  const { characters, syllables, content } = input;
  if (!characters || !syllables?.length) throw new Error('Parola o pinyin mancanti');
  const d = repo.data;

  // 1. Contenuto (chiave: id stabile della sorgente, es. 'demo' o l'URL canonico)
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

  // 2. Parola (chiave: caratteri + lettura: 行 háng ≠ 行 xíng)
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
      meaning: input.meaning ?? null,
      notes: null,
    };
    d.lexical_items.push(item);
  } else if (!item.meaning && input.meaning) {
    item.meaning = input.meaning;
    item.updated_at = now;
    item.version += 1;
  }

  // 3. Occorrenza (chiave: parola + contenuto + segmento + istante)
  const ts = input.timestamp_ms ?? null;
  let occ = d.occurrences.find(
    (o) =>
      !o.deleted_at &&
      o.lexical_item_id === item.id &&
      o.content_id === c.id &&
      (o.segment_ref ?? null) === (input.segment_ref ?? null) &&
      (o.timestamp_ms ?? null) === ts,
  );
  const occurrenceIsNew = !occ;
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

  // 4. Salvataggio della parola (uno solo per parola: l'azione è idempotente)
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
      note: null,
    };
    d.saves.push(save);
  }

  const status = !wasSaved ? 'saved' : occurrenceIsNew ? 'new-context' : 'duplicate';
  const persisted = status === 'duplicate' ? true : repo.commit();
  return { status, persisted, item, occurrence: occ };
}

/** Occorrenze di una parola salvata (contesti in cui l'ha incontrata). */
export const occurrencesOf = (repo, itemId) =>
  repo.data.occurrences.filter((o) => !o.deleted_at && o.lexical_item_id === itemId);
