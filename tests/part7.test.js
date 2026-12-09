import { describe, it, expect } from 'vitest';
import {
  createRepo,
  saveWord,
  saveSentence,
  findSavedSentence,
  LIBRARY_KEY,
} from '../src/library/repo.js';
import {
  createCollection,
  renameCollection,
  moveCollection,
  deleteCollection,
  addToCollection,
  removeFromCollection,
  moveItem,
  itemsOf,
  childrenOf,
  pathOf,
  collectionsOf,
  LibraryError,
} from '../src/library/collections.js';
import {
  addDraft,
  listDrafts,
  updateDraft,
  removeDraft,
  moveDraft,
} from '../src/library/drafts.js';
import { searchSaved, facets, reopenHash, dayStart } from '../src/library/query.js';

const store = (init = {}) => {
  const d = { ...init };
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const video = { id: 'demo', type: 'video', title: 'Lezione di prova', url: null };
const news = {
  id: 'notizia-1',
  type: 'news',
  title: 'Notizia sulla banca',
  url: 'https://ex.cn/1',
};
const word = (over = {}) => ({
  characters: '银行',
  syllables: ['yín', 'háng'],
  meaning: 'banca',
  sentence: '我们去银行。',
  translation: 'Andiamo in banca.',
  content: video,
  timestamp_ms: 19000,
  segment_ref: 's4',
  ...over,
});
const sentence = (over = {}) => ({
  sentence: '你好，我叫小明。',
  translation: 'Ciao, mi chiamo Xiaoming.',
  content: video,
  timestamp_ms: 4000,
  segment_ref: 's1',
  ...over,
});
const D1 = new Date(2026, 0, 10, 12).getTime();
const D2 = new Date(2026, 0, 20, 12).getTime();

describe('salvataggio di una frase', () => {
  it('salva frase, traduzione, fonte, momento e segmento', () => {
    const repo = createRepo(store());
    const r = saveSentence(repo, sentence(), D1);
    expect(r.status).toBe('saved');
    expect(r.save).toMatchObject({
      kind: 'sentence',
      sentence: '你好，我叫小明。',
      translation: 'Ciao, mi chiamo Xiaoming.',
      timestamp_ms: 4000,
      segment_ref: 's1',
      lexical_item_id: null,
    });
    expect(repo.data.contents).toHaveLength(1);
  });
  it('è idempotente: la stessa frase nello stesso punto non si duplica', () => {
    const repo = createRepo(store());
    saveSentence(repo, sentence());
    expect(saveSentence(repo, sentence()).status).toBe('duplicate');
    expect(repo.data.saves).toHaveLength(1);
    expect(findSavedSentence(repo, sentence())).not.toBeNull();
    expect(saveSentence(repo, sentence({ timestamp_ms: 9000 })).status).toBe('saved');
  });
  it('rifiuta una frase vuota senza scrivere nulla', () => {
    const repo = createRepo(store());
    expect(() => saveSentence(repo, sentence({ sentence: '  ' }))).toThrow(/Frase mancante/);
    expect(repo.data.contents).toHaveLength(0);
  });
  it('persiste e si rilegge dal dispositivo', () => {
    const s = store();
    saveSentence(createRepo(s), sentence());
    const again = createRepo(s);
    expect(again.data.saves).toHaveLength(1);
    expect(JSON.parse(s.d[LIBRARY_KEY]).collections).toEqual([]);
  });
});

describe('una parola salvata ritrova il suo contesto', () => {
  it('la riga porta frase, fonte, momento e il collegamento per riaprire il video', () => {
    const repo = createRepo(store());
    saveWord(repo, word(), D1);
    const [row] = searchSaved(repo);
    expect(row).toMatchObject({
      kind: 'word',
      characters: '银行',
      sentence: '我们去银行。',
      translation: 'Andiamo in banca.',
      timestamp_ms: 19000,
      content: { title: 'Lezione di prova', source_key: 'demo' },
    });
    expect(reopenHash(row)).toBe('#leggi/demo@19000');
  });
  it('un contenuto senza id riapribile non produce collegamenti', () => {
    expect(
      reopenHash({ content: { source_key: 'https://ex.cn/a b' }, timestamp_ms: 1 }),
    ).toBeNull();
    expect(reopenHash({ content: null })).toBeNull();
  });
});

describe('ricerca e filtri', () => {
  const build = () => {
    const repo = createRepo(store());
    saveWord(repo, word(), D1);
    saveWord(
      repo,
      word({
        characters: '饭店',
        syllables: ['fàn', 'diàn'],
        meaning: 'ristorante',
        sentence: '饭店在哪儿？',
        translation: 'Dov’è il ristorante?',
        content: news,
        timestamp_ms: null,
        segment_ref: null,
      }),
      D2,
    );
    saveSentence(repo, sentence(), D2 + 1000);
    return repo;
  };
  it('senza filtri: tutto, dal più recente', () => {
    const rows = searchSaved(build());
    expect(rows).toHaveLength(3);
    expect(rows[0].saved_at).toBeGreaterThanOrEqual(rows[2].saved_at);
  });
  it('testo: carattere, pinyin con o senza toni, significato, traduzione, titolo', () => {
    const repo = build();
    expect(searchSaved(repo, { text: '饭店' })).toHaveLength(1);
    expect(searchSaved(repo, { text: 'fan dian' })).toHaveLength(0); // lo spazio separa: il pinyin è unito
    expect(searchSaved(repo, { text: 'fandian' })).toHaveLength(1);
    expect(searchSaved(repo, { text: 'fàndiàn' })).toHaveLength(1);
    expect(searchSaved(repo, { text: 'RISTORANTE' })).toHaveLength(1);
    expect(searchSaved(repo, { text: 'banca' })).toHaveLength(2); // significato e titolo della fonte
    expect(searchSaved(repo, { text: 'ciao' })).toHaveLength(1);
    expect(searchSaved(repo, { text: 'notizia sulla' })).toHaveLength(1);
    expect(searchSaved(repo, { text: 'zzz' })).toHaveLength(0);
  });
  it('genere, fonte e tipologia', () => {
    const repo = build();
    expect(searchSaved(repo, { kind: 'sentence' })).toHaveLength(1);
    expect(searchSaved(repo, { kind: 'word' })).toHaveLength(2);
    expect(searchSaved(repo, { source: 'notizia-1' })).toHaveLength(1);
    expect(searchSaved(repo, { type: 'video' })).toHaveLength(2);
    expect(searchSaved(repo, { type: 'news', kind: 'sentence' })).toHaveLength(0);
  });
  it('data: intervallo con giorno finale incluso', () => {
    const repo = build();
    expect(searchSaved(repo, { from: '2026-01-10', to: '2026-01-10' })).toHaveLength(1);
    expect(searchSaved(repo, { from: '2026-01-11' })).toHaveLength(2);
    expect(searchSaved(repo, { to: '2026-01-19' })).toHaveLength(1);
    expect(searchSaved(repo, { from: '2026-01-20', to: '2026-01-20' })).toHaveLength(2);
    expect(searchSaved(repo, { from: 'non-una-data' })).toHaveLength(3);
    expect(dayStart('2026-02-30')).not.toBeNull(); // JS normalizza: non solleva
  });
  it('i filtri si combinano e le opzioni disponibili vengono dai dati', () => {
    const repo = build();
    expect(searchSaved(repo, { text: 'banca', type: 'video', from: '2026-01-01' })).toHaveLength(1);
    const f = facets(repo);
    expect(f.types).toEqual(['news', 'video']);
    expect(f.sources.map((s) => s.key).sort()).toEqual(['demo', 'notizia-1']);
  });
  it('i salvataggi eliminati non compaiono', () => {
    const repo = build();
    repo.data.saves[0].deleted_at = Date.now();
    expect(searchSaved(repo)).toHaveLength(2);
  });
});

describe('raccolte in cartelle', () => {
  it('crea, annida, rinomina e sposta', () => {
    const repo = createRepo(store());
    const a = createCollection(repo, '  Viaggi ');
    const b = createCollection(repo, 'Cina', a.id);
    expect(a.name).toBe('Viaggi');
    expect(pathOf(repo, b.id)).toEqual(['Viaggi', 'Cina']);
    renameCollection(repo, b.id, 'Cina del Sud');
    expect(pathOf(repo, b.id)).toEqual(['Viaggi', 'Cina del Sud']);
    const c = createCollection(repo, 'Studio');
    moveCollection(repo, b.id, c.id);
    expect(pathOf(repo, b.id)).toEqual(['Studio', 'Cina del Sud']);
    moveCollection(repo, b.id, null);
    expect(childrenOf(repo, null).map((x) => x.name)).toContain('Cina del Sud');
  });
  it('nome vuoto o duplicato (stesso livello, senza distinguere maiuscole) rifiutato', () => {
    const repo = createCollection && createRepo(store());
    createCollection(repo, 'Cibo');
    expect(() => createCollection(repo, ' ')).toThrow(LibraryError);
    expect(() => createCollection(repo, 'cibo')).toThrow(/Esiste già/);
    const sub = createCollection(repo, 'Altro');
    expect(() => createCollection(repo, 'CIBO', sub.id)).not.toThrow();
  });
  it('impedisce i cicli', () => {
    const repo = createRepo(store());
    const a = createCollection(repo, 'A');
    const b = createCollection(repo, 'B', a.id);
    const c = createCollection(repo, 'C', b.id);
    expect(() => moveCollection(repo, a.id, c.id)).toThrow(/sottocartella/);
    expect(() => moveCollection(repo, a.id, a.id)).toThrow(LibraryError);
  });
  it('contenuti e parole: aggiungi, sposta, rimuovi senza duplicati', () => {
    const repo = createRepo(store());
    const r = saveWord(repo, word(), D1);
    const a = createCollection(repo, 'A');
    const b = createCollection(repo, 'B');
    expect(addToCollection(repo, a.id, 'word', r.item.id)).toBe(true);
    expect(addToCollection(repo, a.id, 'word', r.item.id)).toBe(false);
    addToCollection(repo, a.id, 'content', r.occurrence.content_id);
    expect(itemsOf(repo, a.id)).toHaveLength(2);
    moveItem(repo, 'word', r.item.id, a.id, b.id);
    expect(itemsOf(repo, a.id).map((i) => i.kind)).toEqual(['content']);
    expect(collectionsOf(repo, 'word', r.item.id).map((c) => c.name)).toEqual(['B']);
    expect(removeFromCollection(repo, b.id, 'word', r.item.id)).toBe(true);
    expect(itemsOf(repo, b.id)).toHaveLength(0);
  });
  it('eliminare una cartella: sottocartelle alla radice, parole e contenuti restano salvati', () => {
    const repo = createRepo(store());
    const r = saveWord(repo, word(), D1);
    const a = createCollection(repo, 'A');
    const b = createCollection(repo, 'B', a.id);
    addToCollection(repo, a.id, 'word', r.item.id);
    expect(deleteCollection(repo, a.id)).toBe(true);
    expect(childrenOf(repo, null).map((c) => c.id)).toEqual([b.id]);
    expect(repo.data.collection_lexical_items).toHaveLength(0);
    expect(searchSaved(repo)).toHaveLength(1);
    expect(deleteCollection(repo, a.id)).toBe(false);
  });
  it('si rilegge dal dispositivo', () => {
    const s = store();
    const repo = createRepo(s);
    createCollection(repo, 'Persistente');
    expect(childrenOf(createRepo(s), null).map((c) => c.name)).toEqual(['Persistente']);
  });
});

describe('bozze', () => {
  it('note, frasi e parole; modifica e conferma dei limiti', () => {
    const repo = createRepo(store());
    const { draft } = addDraft(repo, { kind: 'note', text: ' da ripassare ' });
    expect(draft.text).toBe('da ripassare');
    addDraft(repo, { kind: 'sentence', text: '你好。', content: video });
    const w = addDraft(repo, { ...word(), kind: 'word' });
    expect(w.draft.lexical_item_id).toBeTruthy();
    expect(repo.data.saves).toHaveLength(0); // una bozza NON è un salvataggio
    expect(listDrafts(repo).map((d) => d.kind)).toEqual(['note', 'sentence', 'word']);
    updateDraft(repo, draft.id, 'ripassare domani');
    expect(listDrafts(repo)[0].text).toBe('ripassare domani');
    expect(() => updateDraft(repo, draft.id, '  ')).toThrow(/vuoto/);
    expect(() => addDraft(repo, { kind: 'note', text: '' })).toThrow(/Scrivi/);
    expect(() => addDraft(repo, { kind: 'altro', text: 'x' })).toThrow();
  });
  it('riordina e rinumera; eliminare mantiene le posizioni contigue', () => {
    const repo = createRepo(store());
    const ids = ['uno', 'due', 'tre'].map(
      (t) => addDraft(repo, { kind: 'note', text: t }).draft.id,
    );
    expect(moveDraft(repo, ids[2], -1)).toBe(1);
    expect(listDrafts(repo).map((d) => d.text)).toEqual(['uno', 'tre', 'due']);
    expect(moveDraft(repo, ids[0], -1)).toBeNull();
    expect(moveDraft(repo, ids[1], 1)).toBeNull();
    removeDraft(repo, ids[0]);
    expect(listDrafts(repo).map((d) => [d.text, d.position])).toEqual([
      ['tre', 0],
      ['due', 1],
    ]);
  });
  it('la stessa parola o frase non si duplica nelle bozze', () => {
    const repo = createRepo(store());
    expect(addDraft(repo, { ...word(), kind: 'word' }).duplicate).toBe(false);
    expect(addDraft(repo, { ...word(), kind: 'word' }).duplicate).toBe(true);
    expect(listDrafts(repo)).toHaveLength(1);
  });
  it('le bozze sopravvivono al ricaricamento', () => {
    const s = store();
    addDraft(createRepo(s), { kind: 'note', text: 'resta' });
    expect(listDrafts(createRepo(s)).map((d) => d.text)).toEqual(['resta']);
  });
});
