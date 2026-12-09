import { describe, it, expect } from 'vitest';
import {
  createRepo,
  saveWord,
  findSavedWord,
  occurrencesOf,
  LIBRARY_KEY,
} from '../src/library/repo.js';

const store = (init = {}) => {
  const d = { ...init };
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const content = { id: 'demo', type: 'video', title: 'Lezione di prova', url: null };
const bank = {
  characters: '银行',
  syllables: ['yín', 'háng'],
  meaning: 'banca',
  sentence: '我们去银行，然后去饭店。',
  translation: 'Andiamo in banca, poi al ristorante.',
  content,
  timestamp_ms: 19000,
  segment_ref: 's4',
};

describe('Add to Hanzi: salvataggio con contesto', () => {
  it('salva parola, pinyin, traduzione, frase, fonte, timestamp e segmento', () => {
    const repo = createRepo(store());
    const r = saveWord(repo, bank);
    expect(r.status).toBe('saved');
    expect(r.persisted).toBe(true);
    expect(r.item).toMatchObject({
      characters: '银行',
      pinyin: 'yínháng',
      pinyin_key: 'yin2hang2',
      meaning: 'banca',
    });
    expect(r.occurrence).toMatchObject({
      sentence: bank.sentence,
      timestamp_ms: 19000,
      segment_ref: 's4',
      context: bank.translation,
    });
    const d = repo.data;
    expect(d.contents[0]).toMatchObject({
      source_key: 'demo',
      type: 'video',
      title: 'Lezione di prova',
    });
    expect([d.contents, d.lexical_items, d.occurrences, d.saves].map((a) => a.length)).toEqual([
      1, 1, 1, 1,
    ]);
    expect(d.saves[0]).toMatchObject({
      kind: 'word',
      lexical_item_id: r.item.id,
      occurrence_id: r.occurrence.id,
    });
  });
  it('ogni entità ha id, date, versione (come lo schema condiviso)', () => {
    const repo = createRepo(store());
    saveWord(repo, bank, 1234);
    for (const rows of Object.values(repo.data)) {
      for (const row of rows) {
        expect(row.id).toBeTruthy();
        expect(row).toMatchObject({
          created_at: 1234,
          updated_at: 1234,
          version: 1,
          deleted_at: null,
        });
      }
    }
  });
  it('lo stesso salvataggio due volte: nessun duplicato', () => {
    const repo = createRepo(store());
    saveWord(repo, bank);
    const again = saveWord(repo, bank);
    expect(again.status).toBe('duplicate');
    expect(repo.data.saves).toHaveLength(1);
    expect(repo.data.occurrences).toHaveLength(1);
    expect(repo.data.lexical_items).toHaveLength(1);
  });
  it('stessa parola in un altro punto: resta una parola, si aggiunge il nuovo contesto', () => {
    const repo = createRepo(store());
    const first = saveWord(repo, bank);
    const again = saveWord(repo, {
      ...bank,
      sentence: 'altra frase',
      timestamp_ms: 30000,
      segment_ref: 's6',
    });
    expect(again.status).toBe('new-context');
    expect(repo.data.lexical_items).toHaveLength(1);
    expect(repo.data.saves).toHaveLength(1);
    expect(occurrencesOf(repo, first.item.id)).toHaveLength(2);
  });
  it('stessa parola in un altro contenuto: due contenuti, una parola', () => {
    const repo = createRepo(store());
    saveWord(repo, bank);
    saveWord(repo, { ...bank, content: { id: 'altro', type: 'music', title: 'Canzone' } });
    expect(repo.data.contents).toHaveLength(2);
    expect(repo.data.lexical_items).toHaveLength(1);
  });
  it('stessi caratteri, lettura diversa (行 háng / xíng): parole diverse', () => {
    const repo = createRepo(store());
    saveWord(repo, { ...bank, characters: '行', syllables: ['háng'] });
    saveWord(repo, { ...bank, characters: '行', syllables: ['xíng'] });
    expect(repo.data.lexical_items).toHaveLength(2);
  });
  it('un significato assente si completa se arriva dopo, senza sovrascrivere uno esistente', () => {
    const repo = createRepo(store());
    saveWord(repo, { ...bank, meaning: null });
    saveWord(repo, { ...bank, meaning: 'banca', timestamp_ms: 1 });
    saveWord(repo, { ...bank, meaning: 'altro', timestamp_ms: 2 });
    expect(repo.data.lexical_items[0].meaning).toBe('banca');
    expect(repo.data.lexical_items[0].version).toBe(2);
  });
  it('findSavedWord riconosce le parole già in Hanzi', () => {
    const repo = createRepo(store());
    expect(findSavedWord(repo, '银行', ['yín', 'háng'])).toBeNull();
    saveWord(repo, bank);
    expect(findSavedWord(repo, '银行', ['yín', 'háng'])).not.toBeNull();
    expect(findSavedWord(repo, '银行', ['yín', 'xíng'])).toBeNull();
  });
  it('dati mancanti: errore chiaro, nulla di scritto', () => {
    const repo = createRepo(store());
    expect(() => saveWord(repo, { ...bank, characters: '' })).toThrow(/mancanti/);
    expect(() => saveWord(repo, { ...bank, syllables: [] })).toThrow(/mancanti/);
    expect(repo.data.contents).toHaveLength(0);
  });
});

describe('persistenza', () => {
  it('i dati sopravvivono a un nuovo caricamento', () => {
    const s = store();
    saveWord(createRepo(s), bank);
    const reloaded = createRepo(s);
    expect(reloaded.data.lexical_items).toHaveLength(1);
    expect(findSavedWord(reloaded, '银行', ['yín', 'háng'])).not.toBeNull();
    expect(saveWord(reloaded, bank).status).toBe('duplicate');
  });
  it('storage pieno o negato: lo stato resta in memoria e persisted=false', () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    const repo = createRepo(full);
    const r = saveWord(repo, bank);
    expect(r.persisted).toBe(false);
    expect(repo.data.saves).toHaveLength(1);
  });
  it('JSON corrotto: riparte da vuoto senza errori', () => {
    const repo = createRepo(store({ [LIBRARY_KEY]: '{rotto' }));
    expect(repo.data.saves).toEqual([]);
  });
});
