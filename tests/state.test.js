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
import {
  BREAKPOINTS,
  DESKTOP_QUERY,
  layoutFor,
  navStyleFor,
  transcriptSideFor,
} from '../src/layout.js';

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
  it('le quattro viste, nell’ordine della barra, con il Feed come predefinita', () => {
    expect(AREAS).toEqual(['feed', 'raccolte', 'ricerca', 'impostazioni']);
    expect(DEFAULT_AREA).toBe('feed');
  });
  it('Approfondimento non è una vista: non è un hash di navigazione', () => {
    expect(AREAS).not.toContain('approfondimento');
    expect(areaFromHash('#approfondimento')).toBeNull();
    expect(resolveArea('#approfondimento')).toBe('feed');
  });
  it('areaFromHash riconosce le aree, ignorando # e maiuscole', () => {
    expect(areaFromHash('#raccolte')).toBe('raccolte');
    expect(areaFromHash('#Ricerca')).toBe('ricerca');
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
    expect(new Set(AREAS.map(titleFor)).size).toBe(4);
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
  it('il rail a sinistra appare solo da 1100 px; sotto c’è la barra in basso (anche tablet verticale)', () => {
    for (const w of [390, 639, 640, 834, 1099]) expect(navStyleFor(w), String(w)).toBe('bar');
    for (const w of [1100, 1180, 1280]) expect(navStyleFor(w), String(w)).toBe('rail');
  });
  it('la trascrizione sta a destra del player da 1100 px, sotto il player prima', () => {
    expect(transcriptSideFor(390)).toBe('below');
    expect(transcriptSideFor(834)).toBe('below');
    expect(transcriptSideFor(1099)).toBe('below');
    expect(transcriptSideFor(1100)).toBe('right');
    expect(transcriptSideFor(1180)).toBe('right');
  });
  it('le @media di app.css usano gli stessi punti di rottura di layout.js', () => {
    expect(appCss).toContain(`@media (min-width: ${BREAKPOINTS.tablet}px)`);
    expect(appCss).toContain(`@media (min-width: ${BREAKPOINTS.desktop}px)`);
    expect(DESKTOP_QUERY).toBe('(min-width: 1100px)');
  });
});

describe('index.html', () => {
  it('lingua italiana, viewport e manifest', () => {
    expect(html).toMatch(/<html lang="it"/);
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('rel="manifest"');
  });
  it('ogni vista ha pannello, voce di navigazione e titolo; i messaggi vuoti li disegna il codice delle viste', () => {
    for (const a of AREAS) {
      expect(html).toContain(`data-panel="${a}"`);
      expect(html).toMatch(new RegExp(`data-nav="${a}"`));
      expect(html).toContain(`>${LABELS[a]}</h2>`);
    }
    expect((html.match(/class="empty-state"/g) ?? []).length).toBe(0);
    expect(readFileSync('src/feed/ui.js', 'utf8')).toContain('Il feed è vuoto');
    expect(readFileSync('src/library/ui.js', 'utf8')).toContain('Ancora nulla di salvato');
    expect(readFileSync('src/search/ui.js', 'utf8')).toContain('Ancora nulla di salvato');
  });
  it('la barra/rail ha esattamente le quattro voci, nell’ordine del brief, senza Approfondimento', () => {
    const nav = html.match(/<nav[\s\S]*?<\/nav>/)[0];
    const order = [...nav.matchAll(/data-nav="(\w+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['feed', 'raccolte', 'ricerca', 'impostazioni']);
    expect(nav).not.toContain('approfondimento');
  });
  it('Approfondimento è un pannello (aside) fuori dalla navigazione', () => {
    expect(html).toMatch(/<aside[^>]*data-panel="approfondimento"/);
    expect(html).not.toContain('data-nav="approfondimento"');
  });
  it('in alto restano solo titolo, stato rete, aggiornamento e Pinyin: nessun altro comando (Dynamic Island)', () => {
    const header = html.match(/<header[\s\S]*?<\/header>/)[0];
    expect([...header.matchAll(/<(a|button|input|select)\b/g)].length).toBe(2); // Aggiorna l’app + Pinyin
    expect(header).not.toMatch(/<a\b/);
    expect(header).not.toContain('impostazioni');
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

describe('safe area', () => {
  const tokens = readFileSync('src/styles/tokens.css', 'utf8');
  it('i token leggono la safe area del dispositivo', () => {
    expect(tokens).toMatch(/--safe-top:\s*env\(safe-area-inset-top/);
    expect(tokens).toMatch(/--safe-bottom:\s*env\(safe-area-inset-bottom/);
  });
  it('la barra superiore si sposta sotto la safe area, la barra in basso sopra quella inferiore', () => {
    const header = appCss.match(/\.app-header \{[^}]*\}/)[0];
    expect(header).toContain('var(--safe-top)');
    const nav = appCss.match(/\.app-nav \{[^}]*\}/)[0];
    expect(nav).toContain('var(--safe-bottom)');
  });
  it('nessuna posizione fissa in alto ignora la safe area', () => {
    const css = ['app', 'reader', 'feed', 'library', 'settings', 'search']
      .map((f) => readFileSync(`src/styles/${f}.css`, 'utf8'))
      .join('\n');
    for (const m of css.matchAll(/position:\s*fixed;[^}]*\}/g))
      if (/(?:^|[\s{;])top:/m.test(m[0])) expect(m[0], m[0]).toContain('--safe-top');
    expect(css).not.toContain('env(safe-area-inset');
  });
});

describe('parseRoute', () => {
  it('#leggi/<id> apre il lettore nell’area Feed', () => {
    expect(parseRoute('#leggi/demo')).toMatchObject({
      area: 'feed',
      contentId: 'demo',
      startMs: null,
    });
    expect(parseRoute('#leggi/demo-esterno').contentId).toBe('demo-esterno');
  });
  it('le viste: #impostazioni e #ricerca sono viste a sé, non sottoviste del Feed', () => {
    expect(parseRoute('#impostazioni')).toMatchObject({ area: 'impostazioni', contentId: null });
    expect(parseRoute('#ricerca')).toMatchObject({ area: 'ricerca', contentId: null });
    expect(parseRoute('#approfondimento')).toMatchObject({ area: 'feed', contentId: null });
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
