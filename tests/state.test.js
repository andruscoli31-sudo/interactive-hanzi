import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  AREAS,
  DEFAULT_AREA,
  LABELS,
  PINYIN_KEY,
  areaFromHash,
  resolveArea,
  titleFor,
  createPrefs,
} from '../src/state.js';
import { BREAKPOINTS, layoutFor, isSidePanel, TABLET_QUERY } from '../src/layout.js';

const html = readFileSync('index.html', 'utf8');
const appCss = readFileSync('src/styles/app.css', 'utf8');

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

describe('aree e hash', () => {
  it('le tre aree del brief, con il Feed come predefinita', () => {
    expect(AREAS).toEqual(['raccolte', 'feed', 'approfondimento']);
    expect(DEFAULT_AREA).toBe('feed');
  });
  it('areaFromHash riconosce le aree, ignorando # e maiuscole', () => {
    expect(areaFromHash('#raccolte')).toBe('raccolte');
    expect(areaFromHash('#Approfondimento')).toBe('approfondimento');
    expect(areaFromHash('feed')).toBe('feed');
  });
  it('hash vuoto, sconosciuto o strano → null / area predefinita', () => {
    for (const h of ['', '#', '#boh', '#feed/extra', undefined, null]) {
      expect(areaFromHash(h)).toBeNull();
      expect(resolveArea(h)).toBe('feed');
    }
  });
  it('il titolo della pagina cambia con l’area (WCAG 2.4.2)', () => {
    expect(titleFor('raccolte')).toBe('Raccolte · Interactive Hanzi');
    expect(new Set(AREAS.map(titleFor)).size).toBe(3);
  });
});

describe('preferenza pinyin (persistente sul dispositivo)', () => {
  it('di default il pinyin è visibile', () => {
    expect(createPrefs(fakeStorage()).getPinyin()).toBe(true);
  });
  it('lo stato si salva e si rilegge in una nuova sessione', () => {
    const st = fakeStorage();
    const a = createPrefs(st);
    a.togglePinyin();
    expect(st.data[PINYIN_KEY]).toBe('off');
    expect(createPrefs(st).getPinyin()).toBe(false);
    a.togglePinyin();
    expect(createPrefs(st).getPinyin()).toBe(true);
  });
  it('valori corrotti nello storage → visibile', () => {
    expect(createPrefs(fakeStorage({ [PINYIN_KEY]: 'forse' })).getPinyin()).toBe(true);
  });
  it('storage non disponibile o che lancia errori: nessuna eccezione, stato in memoria', () => {
    const broken = {
      getItem() {
        throw new Error('negato');
      },
      setItem() {
        throw new Error('quota');
      },
    };
    const p = createPrefs(broken);
    expect(p.getPinyin()).toBe(true);
    expect(() => p.togglePinyin()).not.toThrow();
    expect(p.getPinyin()).toBe(false);
    const none = createPrefs(undefined);
    none.setPinyin(false);
    expect(none.getPinyin()).toBe(false);
  });
});

describe('layout', () => {
  it('punti di rottura: telefono < 640 ≤ tablet < 1100 ≤ desktop', () => {
    expect(layoutFor(390)).toBe('phone');
    expect(layoutFor(639)).toBe('phone');
    expect(layoutFor(640)).toBe('tablet');
    expect(layoutFor(834)).toBe('tablet');
    expect(layoutFor(1099)).toBe('tablet');
    expect(layoutFor(1100)).toBe('desktop');
  });
  it('su tablet Raccolte e Approfondimento sono pannelli laterali, il Feed no', () => {
    expect(isSidePanel('tablet', 'raccolte')).toBe(true);
    expect(isSidePanel('tablet', 'approfondimento')).toBe(true);
    expect(isSidePanel('tablet', 'feed')).toBe(false);
    expect(isSidePanel('phone', 'raccolte')).toBe(false);
    expect(isSidePanel('desktop', 'approfondimento')).toBe(false);
  });
  it('le @media di app.css usano gli stessi punti di rottura di layout.js', () => {
    expect(appCss).toContain(`@media (min-width: ${BREAKPOINTS.tablet}px)`);
    expect(appCss).toContain(`@media (min-width: ${BREAKPOINTS.desktop}px)`);
    expect(TABLET_QUERY).toBe('(min-width: 640px) and (max-width: 1099px)');
  });
});

describe('index.html', () => {
  it('lingua italiana, viewport e manifest', () => {
    expect(html).toMatch(/<html lang="it"/);
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('rel="manifest"');
  });
  it('ogni area ha pannello, voce di navigazione, titolo e messaggio vuoto in italiano', () => {
    for (const a of AREAS) {
      expect(html).toContain(`data-panel="${a}"`);
      expect(html).toMatch(new RegExp(`data-nav="${a}"`));
      expect(html).toContain(`>${LABELS[a]}</h2>`);
    }
    // Approfondimento è in index.html; i messaggi vuoti di Feed e Raccolte li disegnano src/feed/ui.js e src/library/ui.js.
    expect((html.match(/class="empty-state"/g) ?? []).length).toBe(1);
    expect(html).toContain('Nessuna parola selezionata');
    expect(readFileSync('src/feed/ui.js', 'utf8')).toContain('Il feed è vuoto');
    expect(readFileSync('src/library/ui.js', 'utf8')).toContain('Ancora nulla di salvato');
  });
  it('la barra di navigazione ha esattamente le tre sezioni, nell’ordine del brief', () => {
    const nav = html.match(/<nav[\s\S]*?<\/nav>/)[0];
    const order = [...nav.matchAll(/data-nav="(\w+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['raccolte', 'feed', 'approfondimento']);
  });
  it('il pulsante pinyin è nella barra superiore, con aria-pressed', () => {
    const header = html.match(/<header[\s\S]*?<\/header>/)[0];
    expect(header).toMatch(/id="pinyin-toggle"[^>]*aria-pressed/);
  });
  it('lo script in <head> usa la stessa chiave di state.js (nessun lampo del pinyin)', () => {
    expect(html).toContain(`localStorage.getItem('${PINYIN_KEY}')`);
  });
  it('c’è il link "Vai al contenuto" e un solo <main>', () => {
    expect(html).toContain('class="skip-link"');
    expect((html.match(/<main[\s>]/g) ?? []).length).toBe(1);
  });
});

import { parseRoute } from '../src/state.js';

describe('parseRoute', () => {
  it('#leggi/<id> apre il lettore nell’area Feed', () => {
    expect(parseRoute('#leggi/demo')).toMatchObject({
      area: 'feed',
      contentId: 'demo',
      startMs: null,
    });
    expect(parseRoute('#leggi/demo-esterno').contentId).toBe('demo-esterno');
  });
  it('le aree normali non hanno contenuto; hash strani tornano al Feed', () => {
    expect(parseRoute('#raccolte')).toMatchObject({ area: 'raccolte', contentId: null });
    expect(parseRoute('')).toMatchObject({ area: 'feed', contentId: null });
    expect(parseRoute('#leggi/')).toMatchObject({ area: 'feed', contentId: null });
    expect(parseRoute('#leggi/a/b').contentId).toBeNull();
    expect(parseRoute('#leggi/<script>').contentId).toBeNull();
  });
});

describe('route #parola', () => {
  it('apre la scheda di una parola nell’area Raccolte', () => {
    expect(parseRoute('#parola/8937e331-b1c0-40d6-b0e8-71021c875bca')).toMatchObject({
      area: 'raccolte',
      wordId: '8937e331-b1c0-40d6-b0e8-71021c875bca',
    });
    expect(parseRoute('#parola/../x').wordId).toBeUndefined();
  });
});
