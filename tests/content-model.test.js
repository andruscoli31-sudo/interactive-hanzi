import { describe, it, expect } from 'vitest';
import {
  buildModel,
  segmentsFromCues,
  segmentsFromParagraphs,
  lyricsToParagraphs,
  activeSegmentAt,
  seekTargetOf,
  sentenceDraft,
} from '../src/content/model.js';
import { loadLyrics, saveLyrics, LYRICS_KEY } from '../src/content/lyrics.js';
import { audioUrlOf } from '../src/feed/view.js';
import { createRepo, saveWord } from '../src/library/repo.js';
import { addDraft, listDrafts } from '../src/library/drafts.js';

const store = () => {
  const d = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const cues = [
  { id: 's0', start: 1000, end: 3000, text: '你好。', translation: 'Ciao.' },
  { id: 's1', start: 3000, end: 6000, text: '我们去银行。', translation: null },
];
const yt = { type: 'video', title: 'V', url: 'https://www.youtube.com/watch?v=abcdefghijk' };
const news = {
  type: 'news',
  title: 'N',
  url: 'https://www.example.cn/a',
  excerpt: '今天很好。我们走吧。',
};

describe('modello del contenuto: parti opzionali', () => {
  it('solo testo (articolo): nessun media, segmenti senza orario', () => {
    const m = buildModel({ card: news, article: ['今天很好。我们走吧。'] });
    expect(m.media).toBeNull();
    expect(m.source).toBe('article');
    expect(m.timed).toBe(false);
    expect(m.segments.map((s) => s.start)).toEqual([null, null]);
    expect(m.actions.site).toEqual({ url: news.url, label: 'Apri sul sito' });
  });
  it('solo media (video senza sottotitoli): nessun testo', () => {
    const m = buildModel({ card: { ...yt, excerpt: '' } });
    expect(m.media).toEqual({ kind: 'youtube', videoId: 'abcdefghijk' });
    expect(m.segments).toBeNull();
    expect(m.source).toBeNull();
    expect(m.actions.site.label).toBe('Apri su YouTube');
  });
  it('media e testo insieme: video con sottotitoli → segmenti con orario', () => {
    const m = buildModel({ card: yt, subtitles: cues });
    expect(m.media.kind).toBe('youtube');
    expect(m.source).toBe('subtitles');
    expect(m.timed).toBe(true);
    expect(m.segments[1]).toMatchObject({ id: 's1', start: 3000, text: '我们去银行。' });
  });
  it('canzone: audio solo se la fonte lo offre; testo incollato senza orari', () => {
    const song = {
      type: 'music',
      title: 'C',
      url: 'https://x.cn/s',
      mediaUrl: 'https://x.cn/a.mp3',
    };
    const m = buildModel({ card: song, lyrics: '第一行\n\n第二行\n' });
    expect(m.media).toEqual({ kind: 'audio', url: 'https://x.cn/a.mp3' });
    expect(m.timed).toBe(false);
    expect(m.source).toBe('lyrics');
    expect(m.segments.map((s) => s.text)).toEqual(['第一行', '第二行']);
    expect(buildModel({ card: { ...song, mediaUrl: null }, lyrics: 'x' }).media).toBeNull();
  });
  it('senza testo estratto: ripiego sull’estratto del feed; senza estratto, nessun testo', () => {
    expect(buildModel({ card: news }).source).toBe('excerpt');
    expect(buildModel({ card: { ...news, excerpt: '' } }).segments).toBeNull();
  });
  it('un elenco misto (alcuni segmenti senza orario) non è «con orari»', () => {
    const segs = segmentsFromCues([cues[0], { ...cues[1], start: null, end: null }]);
    expect(activeSegmentAt(segs, 1500)).toBe(-1);
  });
  it('audioUrlOf accetta solo audio', () => {
    expect(audioUrlOf({ url: 'https://x/a.mp3', type: '' })).toBe('https://x/a.mp3');
    expect(audioUrlOf({ url: 'https://x/a', type: 'audio/mpeg' })).toBe('https://x/a');
    expect(audioUrlOf({ url: 'https://x/i.jpg', type: 'image/jpeg' })).toBeNull();
    expect(audioUrlOf(null)).toBeNull();
  });
});

describe('righe con e senza orario', () => {
  const segs = segmentsFromCues(cues);
  it('riga attiva dal tempo di riproduzione', () => {
    expect(activeSegmentAt(segs, 500)).toBe(-1);
    expect(activeSegmentAt(segs, 1500)).toBe(0);
    expect(activeSegmentAt(segs, 3500)).toBe(1);
  });
  it('toccare una riga con orario porta alla posizione giusta', () => {
    expect(seekTargetOf(segs[1])).toBe(3000);
  });
  it('toccare una riga senza orario non avvia nessuna riproduzione', () => {
    const plain = segmentsFromParagraphs(['你好。我们走吧。']);
    expect(plain.map(seekTargetOf)).toEqual([null, null]);
    expect(activeSegmentAt(plain, 1500)).toBe(-1);
  });
  it('righe di una canzone: una per verso, righe vuote ignorate', () => {
    expect(lyricsToParagraphs(' a \r\n\r\n b ')).toEqual(['a', 'b']);
  });
});

describe('selezione → bozza con contesto', () => {
  const content = {
    id: 'web:https://x.cn/a',
    type: 'news',
    title: 'Titolo',
    url: 'https://x.cn/a',
    source: 'Sito',
  };
  it('la bozza contiene frase, fonte e indirizzo (anche per più righe)', () => {
    const repo = createRepo(store());
    const input = sentenceDraft('你好。\n  我们走吧。', content);
    expect(input.text).toBe('你好。 我们走吧。');
    const { draft } = addDraft(repo, input);
    expect(draft.kind).toBe('sentence');
    const row = repo.data.contents.find((c) => c.id === draft.content_id);
    expect(row).toMatchObject({ title: 'Titolo' });
    expect(JSON.stringify(row)).toContain('https://x.cn/a');
  });
  it('la stessa frase due volte non si duplica', () => {
    const repo = createRepo(store());
    addDraft(repo, sentenceDraft('你好。', content));
    const again = addDraft(repo, sentenceDraft('你好。', content));
    expect(again.duplicate).toBe(true);
    expect(listDrafts(repo)).toHaveLength(1);
  });
  it('una parola salvata due volte dal pannello resta una sola', () => {
    const repo = createRepo(store());
    const input = {
      characters: '银行',
      syllables: ['yín', 'háng'],
      sentence: '我们去银行。',
      timestamp_ms: null,
      segment_ref: 'p0s0',
      content,
    };
    saveWord(repo, input);
    saveWord(repo, input);
    expect(repo.data.saves.filter((s) => s.kind === 'word' && !s.deleted_at)).toHaveLength(1);
    expect(repo.data.lexical_items.filter((w) => w.characters === '银行')).toHaveLength(1);
  });
});

describe('testo di canzone sul dispositivo', () => {
  it('si salva, si rilegge e si toglie; non tocca altre chiavi', () => {
    const st = store();
    expect(saveLyrics(st, 'k1', ' 第一行\n第二行 ')).toBe(true);
    expect(loadLyrics(st, 'k1')).toBe('第一行\n第二行');
    expect(Object.keys(st.d)).toEqual([LYRICS_KEY]);
    saveLyrics(st, 'k1', '');
    expect(loadLyrics(st, 'k1')).toBeNull();
  });
  it('archiviazione piena: nessun errore, restituisce false', () => {
    const st = {
      getItem: () => null,
      setItem: () => {
        throw new Error('piena');
      },
    };
    expect(saveLyrics(st, 'k', 'x')).toBe(false);
  });
});
