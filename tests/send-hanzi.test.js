import { describe, it, expect } from 'vitest';
import { createRepo, saveWord } from '../src/library/repo.js';
import { addDraft, listDrafts } from '../src/library/drafts.js';
import {
  recognize,
  prepareDraft,
  buildAiPrompt,
  parseAiAnswer,
  applyAnswer,
  sendDrafts,
  setField,
  fieldsOf,
  sentAt,
  wordDrafts,
} from '../src/library/send.js';
import { parseDictionary } from '../src/dict/dictionary.js';

const store = () => {
  const d = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};
const dict = parseDictionary(
  [
    '银行\tyin2 hang2\tbank\tCL:家[jia1]\tfinancial institution',
    '公园\tgong1 yuan2\tpark; public garden',
    '行\txing2\tto walk',
    '行\thang2\trow; profession',
  ].join('\n') + '\n',
);
const content = { id: 'web:x', type: 'news', title: 'Titolo', url: 'https://x.cn/a' };
const NOW = Date.UTC(2026, 11, 11, 10, 30);

function setup() {
  const repo = createRepo(store());
  saveWord(
    repo,
    {
      characters: '银行',
      syllables: ['yín', 'háng'],
      sentence: '我们去银行。',
      content,
      meaning: 'bank',
    },
    NOW - 5000,
  );
  saveWord(
    repo,
    { characters: '公园', syllables: ['gōng', 'yuán'], sentence: '公园里有很多人。', content },
    NOW - 4000,
  );
  const ids = [];
  for (const [characters, syllables] of [
    ['银行', ['yín', 'háng']],
    ['公园', ['gōng', 'yuán']],
  ]) {
    ids.push(addDraft(repo, { kind: 'word', characters, syllables, content }, NOW - 3000).draft.id);
  }
  return { repo, ids };
}

describe('riconoscimento automatico', () => {
  it('carattere, pinyin con toni, inglese provvisorio e frase dal contesto', () => {
    const { repo } = setup();
    const [d] = wordDrafts(repo);
    expect(recognize(repo, d, dict)).toEqual({
      characters: '银行',
      pinyin: 'yínháng',
      enProv: 'bank; CL:家[jia1]; financial institution',
      ex: '我们去银行。',
    });
  });
  it('senza contesto salvato l’esempio resta vuoto; senza dizionario l’inglese resta vuoto', () => {
    const repo = createRepo(store());
    const d = addDraft(repo, {
      kind: 'word',
      characters: '行',
      syllables: ['háng'],
      content,
    }).draft;
    expect(recognize(repo, d, dict).ex).toBe('');
    expect(recognize(repo, d, dict).enProv).toBe('row; profession'); // la lettura giusta (háng), non xíng
    expect(recognize(repo, d, null).enProv).toBe('');
  });
  it('prepareDraft compila solo i campi vuoti', () => {
    const { repo } = setup();
    const d = wordDrafts(repo)[0];
    setField(repo, d.id, 'ex', 'La mia frase.');
    prepareDraft(repo, d, dict);
    expect(fieldsOf(d).ex).toBe('La mia frase.');
    expect(fieldsOf(d).enProv).toMatch(/^bank/);
  });
});

describe('«Copia per IA»', () => {
  it('contiene le parole, i dati noti e il formato fisso da restituire', () => {
    const { repo } = setup();
    const text = buildAiPrompt(repo, wordDrafts(repo), dict);
    expect(text).toContain('### 银行\npinyin: yínháng');
    expect(text).toContain('esempio dato: 我们去银行。');
    expect(text).toContain('### 公园');
    for (const k of ['### <carattere>', 'pinyin:', 'italiano:', 'esempio:', 'tag:', 'categoria:']) {
      expect(text).toContain(k);
    }
  });
});

describe('«Incolla risposta»: lettura', () => {
  const full = `### 银行
pinyin: yínháng
italiano: banca
esempio: 我们去银行。
tag: soldi, città
categoria: luoghi

### 公园
pinyin: gōngyuán
italiano: parco
esempio: 公园里有很多人。
tag: natura
categoria: luoghi`;
  it('legge i blocchi, i tag come elenco e ignora righe sconosciute', () => {
    const e = parseAiAnswer('```\n' + full + '\nnota: ignorata\n```');
    expect(e).toHaveLength(2);
    expect(e[0]).toEqual({
      characters: '银行',
      fields: {
        pinyin: 'yínháng',
        it: 'banca',
        ex: '我们去银行。',
        tags: ['soldi', 'città'],
        cat: 'luoghi',
      },
    });
  });
  it('risposta completa: compila i campi di tutte le bozze', () => {
    const { repo } = setup();
    expect(applyAnswer(repo, wordDrafts(repo), full, NOW)).toEqual({ ok: true, applied: 2 });
    const [a, b] = wordDrafts(repo);
    expect(fieldsOf(a)).toMatchObject({ it: 'banca', tags: ['soldi', 'città'], cat: 'luoghi' });
    expect(fieldsOf(b).it).toBe('parco');
  });
  it('risposta incompleta (manca una parola): errore chiaro, nulla di parziale', () => {
    const { repo } = setup();
    const before = JSON.stringify(repo.data.drafts);
    const r = applyAnswer(repo, wordDrafts(repo), full.split('### 公园')[0]);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/mancano.*公园/);
    expect(JSON.stringify(repo.data.drafts)).toBe(before);
  });
  it('carattere sconosciuto: errore, nulla di parziale', () => {
    const { repo } = setup();
    const before = JSON.stringify(repo.data.drafts);
    const r = applyAnswer(repo, wordDrafts(repo), full + '\n\n### 苹果\nitaliano: mela');
    expect(r).toMatchObject({ ok: false });
    expect(r.error).toMatch(/non riconosciuta.*苹果/);
    expect(JSON.stringify(repo.data.drafts)).toBe(before);
  });
  it('voce senza traduzione italiana, risposta vuota e voce doppia sono errori', () => {
    const { repo } = setup();
    expect(
      applyAnswer(repo, wordDrafts(repo), '### 银行\ncategoria: x\n### 公园\nitaliano: parco')
        .error,
    ).toMatch(/Manca la traduzione.*银行/);
    expect(applyAnswer(repo, wordDrafts(repo), 'ciao').error).toMatch(/nessuna voce/);
    expect(applyAnswer(repo, wordDrafts(repo), full + '\n### 银行\nitaliano: banca').error).toMatch(
      /due volte/,
    );
  });
  it('omografi: serve il pinyin per scegliere', () => {
    const repo = createRepo(store());
    addDraft(repo, { kind: 'word', characters: '行', syllables: ['xíng'], content });
    addDraft(repo, { kind: 'word', characters: '行', syllables: ['háng'], content });
    const ds = wordDrafts(repo);
    expect(applyAnswer(repo, ds, '### 行\nitaliano: andare\n### 行\nitaliano: fila').error).toMatch(
      /più letture/,
    );
    const ok = applyAnswer(
      repo,
      ds,
      '### 行\npinyin: xíng\nitaliano: andare\n### 行\npinyin: háng\nitaliano: fila',
    );
    expect(ok).toEqual({ ok: true, applied: 2 });
    expect(fieldsOf(ds[0]).it).toBe('andare');
    expect(fieldsOf(ds[1]).it).toBe('fila');
  });
});

describe('«Invia a Hanzi»', () => {
  it('la data di creazione resta; si segna l’invio; i campi vanno nella parola (extra.hanzi)', () => {
    const { repo, ids } = setup();
    const created = repo.data.drafts.map((d) => d.created_at);
    expect(sendDrafts(repo, ids, dict, NOW)).toEqual({ sent: 2, already: 0, skipped: 0 });
    expect(repo.data.drafts.map((d) => d.created_at)).toEqual(created);
    expect(sentAt(repo.data.drafts[0])).toBe(NOW);
    const item = repo.data.lexical_items.find((i) => i.characters === '银行');
    expect(item.extra.hanzi).toMatchObject({ py: 'yínháng', ex: '我们去银行。' });
    expect(item.extra.hanzi.enProv).toMatch(/^bank/);
    expect(item.extra.hanzi.it).toBeUndefined(); // l'italiano arriva dall'IA, mai dal dizionario
  });
  it('idempotente: secondo invio senza duplicati né nuove versioni', () => {
    const { repo, ids } = setup();
    sendDrafts(repo, ids, dict, NOW);
    const snap = JSON.stringify(repo.data);
    expect(sendDrafts(repo, ids, dict, NOW + 9999)).toEqual({ sent: 0, already: 2, skipped: 0 });
    expect(JSON.stringify(repo.data)).toBe(snap);
    expect(repo.data.lexical_items).toHaveLength(2);
    expect(listDrafts(repo)).toHaveLength(2);
  });
  it('non sovrascrive i campi già compilati in Hanzi e riempie solo i vuoti', () => {
    const { repo, ids } = setup();
    const item = repo.data.lexical_items.find((i) => i.characters === '银行');
    item.extra = { hanzi: { it: 'istituto di credito', tags: ['banca'] } }; // già in Hanzi
    applyAnswer(
      repo,
      wordDrafts(repo),
      '### 银行\nitaliano: banca\ntag: soldi\ncategoria: luoghi\n### 公园\nitaliano: parco',
      NOW,
    );
    sendDrafts(repo, ids, dict, NOW);
    expect(item.extra.hanzi.it).toBe('istituto di credito');
    expect(item.extra.hanzi.tags).toEqual(['banca']);
    expect(item.extra.hanzi.cat).toBe('luoghi'); // vuoto → riempito
  });
  it('incollare la risposta dopo l’invio porta i campi nuovi alla parola (solo dove vuoti)', () => {
    const { repo, ids } = setup();
    sendDrafts(repo, ids, dict, NOW);
    applyAnswer(
      repo,
      wordDrafts(repo),
      '### 银行\nitaliano: banca\n### 公园\nitaliano: parco',
      NOW + 1,
    );
    const item = repo.data.lexical_items.find((i) => i.characters === '公园');
    expect(item.extra.hanzi.it).toBe('parco');
  });
  it('frasi e note non sono parole: saltate', () => {
    const { repo } = setup();
    const n = addDraft(repo, { kind: 'note', text: 'una nota' }).draft;
    expect(sendDrafts(repo, [n.id], dict).skipped).toBe(1);
    expect(sentAt(n)).toBeNull();
  });
});

describe('sincronizzazione: nessuna entità nuova', () => {
  it('bozza e parola inviate viaggiano con i campi dello schema (extra) e con la data di creazione', async () => {
    const { toRemote, fromRemote } = await import('../src/sync/mapping.js');
    const { repo, ids } = setup();
    applyAnswer(
      repo,
      wordDrafts(repo),
      '### 银行\nitaliano: banca\n### 公园\nitaliano: parco',
      NOW,
    );
    sendDrafts(repo, ids, dict, NOW);
    const d = repo.data.drafts[0];
    const rd = toRemote('drafts', d, 'u1');
    expect(rd.created_at).toBe(new Date(d.created_at).toISOString());
    expect(rd.extra.sent_at).toBe(NOW);
    expect(rd.extra.fields.it).toBe('banca');
    const item = repo.data.lexical_items.find((i) => i.characters === '银行');
    const ri = toRemote('lexical_items', item, 'u1');
    expect(ri.extra.hanzi.it).toBe('banca');
    // al ritorno dal database non si perde nulla
    expect(
      fromRemote('drafts', { ...rd, version: 1, updated_at: rd.created_at }).extra.sent_at,
    ).toBe(NOW);
  });
});
