import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DEFAULTS,
  SETTINGS_KEY,
  normalizeSettings,
  mergeSettings,
  createSettings,
  applyAppearance,
  ACCENTS,
  CONTENT_TYPES,
} from '../src/settings/settings.js';
import { createBackup, parseBackup, applyBackup, backupFileName } from '../src/settings/backup.js';
import { createRemoteSettings, syncSettings } from '../src/settings/remote.js';
import { createRepo, saveWord, saveSentence } from '../src/library/repo.js';
import { createCollection, addToCollection } from '../src/library/collections.js';
import { addDraft } from '../src/library/drafts.js';
import { createFeedStore, addSource } from '../src/feed/store.js';
import { createReaderPrefs } from '../src/media/modes.js';
import { contrast } from '../src/design/contrast.js';

const store = (init = {}) => {
  const d = { ...init };
  return {
    d,
    getItem: (k) => d[k] ?? null,
    setItem: (k, v) => (d[k] = String(v)),
    removeItem: (k) => delete d[k],
  };
};

describe('impostazioni: schema e normalizzazione', () => {
  it('predefiniti validi per studente A1–A2: pinyin attivo, tutte le tipologie', () => {
    const s = normalizeSettings(undefined);
    expect(s).toEqual(DEFAULTS);
    expect(s.reading.pinyin).toBe(true);
    expect(s.content.types).toEqual(CONTENT_TYPES);
  });
  it('valori fuori elenco o di tipo sbagliato tornano ai predefiniti', () => {
    const s = normalizeSettings({
      appearance: { theme: 'viola', accent: 5, textSize: 'xxl', motion: 'sì' },
      reading: { pinyin: 'on', transcriptSize: 'enorme', rate: 3 },
      content: { types: ['video', 'finto'], interests: ['storia', 'finto'] },
    });
    expect(s.appearance).toEqual(DEFAULTS.appearance);
    expect(s.reading).toEqual(DEFAULTS.reading);
    expect(s.content).toEqual({
      types: ['video'],
      interests: ['storia'],
      cooldownDays: DEFAULTS.content.cooldownDays,
    });
  });
  it('raffreddamento: 14 giorni di partenza, solo valori dell’elenco, nessun numero fisso altrove', () => {
    expect(DEFAULTS.content.cooldownDays).toBe(14);
    expect(normalizeSettings({ content: { cooldownDays: 30 } }).content.cooldownDays).toBe(30);
    for (const bad of [0, -3, 5, 1000, 'a', null, NaN])
      expect(normalizeSettings({ content: { cooldownDays: bad } }).content.cooldownDays).toBe(14);
  });
  it('mai zero tipologie: il feed non può sparire per errore', () => {
    expect(normalizeSettings({ content: { types: [] } }).content.types).toEqual(CONTENT_TYPES);
    expect(normalizeSettings({ content: { types: ['finto'] } }).content.types).toEqual(
      CONTENT_TYPES,
    );
  });
  it('mergeSettings cambia solo ciò che si chiede', () => {
    const s = mergeSettings(DEFAULTS, { appearance: { theme: 'light' }, reading: { rate: 0.75 } });
    expect(s.appearance).toEqual({ ...DEFAULTS.appearance, theme: 'light' });
    expect(s.reading).toEqual({ ...DEFAULTS.reading, rate: 0.75 });
  });
});

describe('impostazioni: salvataggio nel dispositivo', () => {
  it('si salvano, si rileggono e notificano gli ascoltatori', () => {
    const st = store();
    const a = createSettings(st);
    const seen = [];
    a.subscribe((s, persisted) => seen.push([s.appearance.accent, persisted]));
    a.update({ appearance: { accent: 'cyan' } }, 1000);
    expect(seen).toEqual([['cyan', true]]);
    expect(JSON.parse(st.d[SETTINGS_KEY])).toMatchObject({ updated_at: 1000 });
    const b = createSettings(st);
    expect(b.get().appearance.accent).toBe('cyan');
    expect(b.updatedAt).toBe(1000);
  });
  it('JSON corrotto: predefiniti, nessun errore', () => {
    expect(createSettings(store({ [SETTINGS_KEY]: '{rotto' })).get()).toEqual(DEFAULTS);
  });
  it('storage che rifiuta la scrittura: restano in memoria e lo dichiarano', () => {
    const st = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    const s = createSettings(st);
    let persisted = null;
    s.subscribe((_, p) => (persisted = p));
    s.update({ reading: { rate: 1.5 } });
    expect(s.get().reading.rate).toBe(1.5);
    expect(persisted).toBe(false);
  });
  it('reset ripristina i predefiniti', () => {
    const s = createSettings(store());
    s.update({ appearance: { theme: 'light', motion: false } });
    s.reset();
    expect(s.get()).toEqual(DEFAULTS);
  });
});

describe('impostazioni: effetto sul documento', () => {
  const root = () => ({ dataset: {} });
  it('tema, accento, dimensione del testo e animazioni', () => {
    const r = root();
    applyAppearance(
      mergeSettings(DEFAULTS, {
        appearance: { theme: 'light', accent: 'pink', textSize: 'xl', motion: false },
      }),
      r,
    );
    expect(r.dataset).toMatchObject({
      theme: 'light',
      accent: 'pink',
      textSize: 'xl',
      motion: 'off',
    });
    applyAppearance(DEFAULTS, r);
    expect(r.dataset.motion).toBeUndefined();
    expect(r.dataset.theme).toBe('dark');
  });
  it('«come il dispositivo» segue la preferenza del sistema', () => {
    const win = (light) => ({ matchMedia: () => ({ matches: light }) });
    const s = mergeSettings(DEFAULTS, { appearance: { theme: 'system' } });
    const r = root();
    applyAppearance(s, r, win(true));
    expect(r.dataset.theme).toBe('light');
    applyAppearance(s, r, win(false));
    expect(r.dataset.theme).toBe('dark');
  });
  it('la dimensione della trascrizione si propaga alle preferenze del lettore', () => {
    const rp = createReaderPrefs(store());
    const s = createSettings(store());
    s.subscribe((n) => rp.update({ size: n.reading.transcriptSize }));
    s.update({ reading: { transcriptSize: 'lg' } });
    expect(rp.get().size).toBe('lg');
  });
});

describe('colori d’accento: contrasti AA in entrambi i temi', () => {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  const block = (sel) => {
    const m = css.match(new RegExp(`${sel.replace(/[[\]'.]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
    if (!m) throw new Error(`blocco mancante: ${sel}`);
    return Object.fromEntries(
      [...m[1].matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((x) => [x[1], x[2]]),
    );
  };
  const DARK = ['#09090b', '#111114', '#19191e', '#212127', '#2a2a31'];
  const LIGHT = ['#f1f1f3', '#f8f8fa', '#ffffff', '#e8e8ec', '#dcdce2'];
  for (const a of ACCENTS.filter((x) => x !== 'lime')) {
    it(`${a}: testo su riempimento, inchiostro su sfondi scuri e chiari, focus`, () => {
      const dark = block(`[data-accent='${a}']`);
      const light = block(`[data-theme='light'][data-accent='${a}']`);
      for (const fill of ['--color-accent', '--color-accent-hover', '--color-accent-active'])
        expect(contrast('#09090b', dark[fill]), fill).toBeGreaterThanOrEqual(4.5);
      for (const bg of DARK) {
        expect(contrast(dark['--color-accent-ink'], bg), `ink su ${bg}`).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(contrast(dark['--color-focus'], bg), `focus su ${bg}`).toBeGreaterThanOrEqual(3);
      }
      for (const bg of LIGHT)
        expect(
          contrast(light['--color-accent-ink'], bg),
          `ink chiaro su ${bg}`,
        ).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('backup ed esportazione', () => {
  const populate = (st) => {
    const repo = createRepo(st);
    const video = { id: 'demo', type: 'video', title: 'Lezione', url: null };
    const r = saveWord(repo, {
      characters: '银行',
      syllables: ['yín', 'háng'],
      meaning: 'banca',
      sentence: '我们去银行。',
      translation: 'Andiamo in banca.',
      content: video,
      timestamp_ms: 19000,
      segment_ref: 's4',
    });
    saveSentence(repo, {
      sentence: '你好。',
      content: video,
      timestamp_ms: 100,
      segment_ref: 's1',
    });
    const c = createCollection(repo, 'Banche');
    addToCollection(repo, c.id, 'word', r.item.id);
    addDraft(repo, { kind: 'note', text: 'da ripassare' });
    const feed = createFeedStore(st);
    addSource(feed, { kind: 'rss', title: 'Notizie', url: 'https://ex.cn/rss', category: 'news' });
    createSettings(st).update({
      appearance: { accent: 'violet' },
      content: { interests: ['storia'] },
    });
    createReaderPrefs(st).update({ size: 'lg' });
    st.setItem('ih.pinyin', 'off');
    return repo;
  };
  const dump = (st) => JSON.parse(JSON.stringify(st.d));

  it('esporta e reimporta (sostituisci) gli stessi dati su un dispositivo vuoto', () => {
    const a = store();
    populate(a);
    const text = JSON.stringify(createBackup(a, 1_700_000_000_000));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    const b = store();
    const { counts } = applyBackup(b, parsed.backup, 'replace');
    expect(counts).toEqual({ saves: 2, drafts: 1, collections: 1, sources: 1 });
    const A = dump(a);
    const B = dump(b);
    expect(JSON.parse(B['ih.library'])).toEqual(JSON.parse(A['ih.library']));
    expect(JSON.parse(B['ih.feed']).sources).toEqual(JSON.parse(A['ih.feed']).sources);
    expect(B['ih.pinyin']).toBe('off');
    expect(JSON.parse(B['ih.reader']).size).toBe('lg');
    expect(createSettings(b).get()).toEqual(createSettings(a).get());
    // e un secondo giro di esportazione dà gli stessi dati
    expect(createBackup(b, 1_700_000_000_000).data.library).toEqual(
      createBackup(a, 1_700_000_000_000).data.library,
    );
  });
  it('sostituisci cancella ciò che il backup non contiene', () => {
    const a = store();
    populate(a);
    const backup = parseBackup(JSON.stringify(createBackup(a))).backup;
    const b = store();
    addDraft(createRepo(b), { kind: 'note', text: 'vecchia' });
    applyBackup(b, backup, 'replace');
    expect(JSON.parse(b.d['ih.library']).drafts.map((d) => d.text)).toEqual(['da ripassare']);
  });
  it('unisci: nessun duplicato, vince la modifica più recente, i dati locali restano', () => {
    const a = store();
    populate(a);
    const backup = parseBackup(JSON.stringify(createBackup(a))).backup;
    const b = store();
    const repoB = createRepo(b);
    addDraft(repoB, { kind: 'note', text: 'solo qui' });
    applyBackup(b, backup, 'merge');
    applyBackup(b, backup, 'merge'); // idempotente
    const lib = JSON.parse(b.d['ih.library']);
    expect(lib.saves).toHaveLength(2);
    expect(lib.drafts.map((d) => d.text).sort()).toEqual(['da ripassare', 'solo qui']);
    expect(lib.collection_lexical_items).toHaveLength(1);
    // la versione più recente di una riga vince
    const edited = structuredClone(backup);
    edited.data.library.collections[0].name = 'Banche e posta';
    edited.data.library.collections[0].updated_at += 5000;
    applyBackup(b, edited, 'merge');
    expect(JSON.parse(b.d['ih.library']).collections[0].name).toBe('Banche e posta');
    const stale = structuredClone(backup);
    stale.data.library.collections[0].name = 'Vecchio nome';
    applyBackup(b, stale, 'merge');
    expect(JSON.parse(b.d['ih.library']).collections[0].name).toBe('Banche e posta');
  });
  it('file non validi sono respinti con un messaggio chiaro e senza toccare i dati', () => {
    expect(parseBackup('').error).toMatch(/vuoto/);
    expect(parseBackup('{rotto').error).toMatch(/JSON valido/);
    expect(parseBackup('{"app":"altro"}').error).toMatch(/non è un backup/);
    expect(parseBackup('{"app":"interactive-hanzi","format":99,"data":{}}').error).toMatch(
      /non supportato/,
    );
    expect(parseBackup('{"app":"interactive-hanzi","format":1}').error).toMatch(
      /non contiene dati/,
    );
    expect(
      parseBackup('{"app":"interactive-hanzi","format":1,"data":{"library":{"saves":5}}}').error,
    ).toMatch(/saves/);
  });
  it('il backup non contiene chiavi né segreti e ha un nome con la data', () => {
    const a = store();
    populate(a);
    const text = JSON.stringify(createBackup(a));
    expect(text).not.toMatch(/service_role|password|anon/i);
    expect(backupFileName(Date.UTC(2026, 11, 9))).toBe('interactive-hanzi-backup-2026-12-09.json');
  });
  it('un backup di impostazioni alterate viene normalizzato in importazione', () => {
    const a = store();
    populate(a);
    const backup = parseBackup(JSON.stringify(createBackup(a))).backup;
    backup.data.settings = { settings: { appearance: { theme: 'neon' } } };
    const b = store();
    applyBackup(b, backup, 'replace');
    expect(createSettings(b).get().appearance.theme).toBe('dark');
  });
});

describe('impostazioni nel database (RLS: una riga per utente)', () => {
  const config = { supabaseUrl: 'https://p.supabase.co/', anonKey: 'anon-pubblica' };
  const session = { accessToken: 'jwt-utente', userId: 'u-1' };
  const fakeFetch = (rows = []) => {
    const calls = [];
    const fn = async (url, init = {}) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => rows };
    };
    return { fn, calls };
  };
  it('senza sessione o configurazione: non disponibile, con motivo, nessuna chiamata', async () => {
    const { fn, calls } = fakeFetch();
    const r = createRemoteSettings({ config, getSession: () => null, fetchFn: fn });
    expect(r.available()).toBe(false);
    expect(r.reason()).toMatch(/Accesso all’account/);
    expect(await r.pull()).toBeNull();
    expect(await r.push(DEFAULTS)).toBe(false);
    expect(createRemoteSettings({ config: {}, fetchFn: fn }).reason()).toMatch(/non configurato/);
    expect(calls).toHaveLength(0);
  });
  it('push: upsert per utente con la chiave pubblica e il token dell’utente', async () => {
    const { fn, calls } = fakeFetch();
    const r = createRemoteSettings({ config, getSession: () => session, fetchFn: fn });
    expect(await r.push(DEFAULTS)).toBe(true);
    const c = calls[0];
    expect(c.url).toBe('https://p.supabase.co/rest/v1/user_settings?on_conflict=user_id');
    expect(c.init.method).toBe('POST');
    expect(c.init.headers).toMatchObject({
      apikey: 'anon-pubblica',
      Authorization: 'Bearer jwt-utente',
    });
    expect(c.init.headers.Prefer).toContain('merge-duplicates');
    expect(JSON.parse(c.init.body)).toMatchObject({ user_id: 'u-1', settings: DEFAULTS });
  });
  it('pull normalizza ciò che arriva; errori HTTP diventano messaggi in italiano', async () => {
    const ok = createRemoteSettings({
      config,
      getSession: () => session,
      fetchFn: fakeFetch([
        { settings: { appearance: { theme: 'light' } }, updated_at: '2026-12-09T10:00:00Z' },
      ]).fn,
    });
    const got = await ok.pull();
    expect(got.settings.appearance.theme).toBe('light');
    expect(got.updatedAt).toBe(Date.parse('2026-12-09T10:00:00Z'));
    const bad = createRemoteSettings({
      config,
      getSession: () => session,
      fetchFn: async () => ({ ok: false, status: 401 }),
    });
    await expect(bad.pull()).rejects.toThrow(/non riuscita \(401\)/);
  });
  it('conflitto: l’ultima modifica vince, in entrambe le direzioni', async () => {
    const mk = (remoteAt, localAt) => {
      const local = createSettings(store());
      local.update({ appearance: { accent: 'cyan' } }, localAt);
      const pushed = [];
      const remote = {
        available: () => true,
        pull: async () =>
          remoteAt == null
            ? null
            : {
                settings: normalizeSettings({ appearance: { accent: 'pink' } }),
                updatedAt: remoteAt,
              },
        push: async (s) => pushed.push(s),
      };
      return { local, remote, pushed };
    };
    let t = mk(2000, 1000);
    expect(await syncSettings(t.local, t.remote)).toBe('pulled');
    expect(t.local.get().appearance.accent).toBe('pink');
    t = mk(1000, 2000);
    expect(await syncSettings(t.local, t.remote)).toBe('pushed');
    expect(t.pushed[0].appearance.accent).toBe('cyan');
    t = mk(null, 1000);
    expect(await syncSettings(t.local, t.remote)).toBe('pushed');
    t = mk(1000, 1000);
    expect(await syncSettings(t.local, t.remote)).toBe('same');
    expect(await syncSettings(t.local, { available: () => false })).toBe('offline');
  });
});
