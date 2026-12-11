import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCss, declarations, themeTokens } from '../src/design/css.js';
import { contrast, luminance } from '../src/design/contrast.js';
import { buildPairs } from '../src/design/contrast-pairs.js';

const tokensCss = readFileSync('src/styles/tokens.css', 'utf8');
const componentsCss = readFileSync('src/styles/components.css', 'utf8');
const appCss =
  readFileSync('src/styles/app.css', 'utf8') +
  readFileSync('src/styles/reader.css', 'utf8') +
  readFileSync('src/styles/feed.css', 'utf8') +
  readFileSync('src/styles/library.css', 'utf8') +
  readFileSync('src/styles/settings.css', 'utf8') +
  readFileSync('src/styles/search.css', 'utf8');
const fontsCss = readFileSync('src/styles/fonts.css', 'utf8');
const themes = themeTokens(tokensCss);

describe('contrasto', () => {
  it('formula WCAG: nero/bianco = 21, uguali = 1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
  });

  for (const theme of ['dark', 'light']) {
    describe(`tema ${theme}`, () => {
      for (const p of buildPairs()) {
        it(`${p.fg} su ${p.bg} ≥ ${p.min} (${p.use})`, () => {
          const fg = themes[theme][p.fg];
          const bg = themes[theme][p.bg];
          expect(fg, p.fg).toBeDefined();
          expect(bg, p.bg).toBeDefined();
          expect(contrast(fg, bg)).toBeGreaterThanOrEqual(p.min);
        });
      }
    });
  }

  it('--text-muted non raggiunge 4.5:1 sui fondi scuri: va usato solo su elementi disabilitati', () => {
    // Documenta il limite noto del valore #71717A dell'addendum.
    expect(contrast(themes.dark['--text-muted'], themes.dark['--bg-base'])).toBeLessThan(4.5);
  });

  it('--text-muted compare solo in regole per stati disabilitati', () => {
    for (const r of parseCss(componentsCss)) {
      if (declarations(r.body).some(([, v]) => v.includes('--text-muted'))) {
        expect(r.selector, r.selector).toMatch(/disabled|is-disabled/);
      }
    }
  });
});

describe('token del Design System 1.0 (tema scuro)', () => {
  const d = themes.dark;
  it('palette esatta', () => {
    expect(d['--bg-base']).toBe('#09090b');
    expect(d['--bg-surface']).toBe('#111114');
    expect(d['--bg-elevated']).toBe('#19191e');
    expect(d['--color-accent']).toBe('#c6ff00');
    expect(d['--text-primary']).toBe('#f4f4f5');
    expect(d['--text-secondary']).toBe('#a1a1aa');
    expect(d['--text-muted']).toBe('#71717a');
    expect(d['--border-default']).toBe('#29292f');
    expect(d['--color-audio']).toBe('#00d9ff');
    expect(d['--color-music']).toBe('#ff3dab');
    expect(d['--color-insight']).toBe('#a78bfa');
    expect(d['--color-warning']).toBe('#ff9f43');
  });
  it('raggi 5, 9, 13, 18', () => {
    const r = ['sm', 'md', 'lg', 'xl'].map((k) => d[`--radius-${k}`]);
    expect(r).toEqual(['5px', '9px', '13px', '18px']);
  });
  it('spaziatura su multipli di 4 px', () => {
    const s = Object.entries(d).filter(([k]) => k.startsWith('--space-'));
    expect(s.map(([, v]) => parseInt(v))).toEqual([4, 8, 12, 16, 24, 32, 48]);
  });
  it('durate di movimento negli intervalli del sistema', () => {
    const ms = (k) => parseInt(d[k]);
    expect(ms('--motion-fast')).toBeGreaterThanOrEqual(120);
    expect(ms('--motion-fast')).toBeLessThanOrEqual(160);
    expect(ms('--motion-small')).toBeGreaterThanOrEqual(180);
    expect(ms('--motion-small')).toBeLessThanOrEqual(240);
    expect(ms('--motion-view')).toBeGreaterThanOrEqual(250);
    expect(ms('--motion-view')).toBeLessThanOrEqual(350);
    expect(ms('--motion-side')).toBeGreaterThanOrEqual(350);
    expect(ms('--motion-side')).toBeLessThanOrEqual(450);
  });
  it('dimensioni del cinese 21–25 px, pinyin/traduzioni 15–17 px (a scala 1)', () => {
    const px = (k) => parseFloat(d[k]) * 16;
    const hanzi = px('--font-size-hanzi');
    expect(hanzi * 0.875).toBeGreaterThanOrEqual(21);
    expect(hanzi * 1.04).toBeLessThanOrEqual(25);
    expect(px('--font-size-body')).toBeGreaterThanOrEqual(15);
    expect(px('--font-size-body')).toBeLessThanOrEqual(17);
  });
  it('le quattro famiglie tipografiche sono definite e incluse in locale', () => {
    for (const [tok, fam] of [
      ['--font-ui', 'Geist'],
      ['--font-hanzi', 'Noto Sans SC'],
      ['--font-text', 'Inter'],
      ['--font-mono', 'IBM Plex Mono'],
    ]) {
      expect(d[tok]).toContain(fam);
      expect(fontsCss).toContain(fam);
    }
    expect(fontsCss).not.toMatch(/https?:\/\//); // nessun CDN
    expect(fontsCss).toMatch(/Inter Variable[\s\S]*?latin-ext|latin-ext[\s\S]*?Inter Variable/); // toni del pinyin
  });
  it('il tema chiaro ridefinisce colori ma non forme, ritmo e movimento', () => {
    expect(themes.light['--radius-md']).toBe(d['--radius-md']);
    expect(themes.light['--space-4']).toBe(d['--space-4']);
    expect(themes.light['--bg-base']).not.toBe(d['--bg-base']);
  });
});

describe('igiene dei componenti', () => {
  const lines = componentsCss.split('\n').filter((l) => !l.trim().startsWith('@media'));
  const appLines = appCss.split('\n').filter((l) => !l.trim().startsWith('@media'));
  it('nessun colore hard-coded', () => {
    for (const l of [...lines, ...appLines])
      expect(l, l).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });
  it('nessun px o ms hard-coded (solo token), anche nel layout', () => {
    for (const l of [...lines, ...appLines]) expect(l, l).not.toMatch(/\d(px|ms)\b/);
  });
  it('prefers-reduced-motion: token a ~0 e indicatori senza animazione', () => {
    expect(tokensCss).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(tokensCss).toMatch(/\[data-motion='off'\]/);
    const reduce = parseCss(tokensCss).filter((r) => r.media?.includes('reduced-motion'));
    expect(reduce.length).toBeGreaterThan(0);
    for (const k of ['--motion-fast', '--motion-small', '--motion-view', '--motion-side']) {
      expect(reduce[0].body).toContain(`${k}: 0.01ms`);
    }
    const compReduce = parseCss(componentsCss).filter((r) => r.media?.includes('reduced-motion'));
    expect(compReduce.map((r) => r.selector)).toEqual(
      expect.arrayContaining(['.spinner', '.skeleton']),
    );
  });
  it('focus visibile definito per i controlli', () => {
    expect(componentsCss).toMatch(/:focus-visible/);
  });

  const states = {
    'btn-primary': { aliases: ['.btn-primary', '.btn'] },
    'btn-secondary': { aliases: ['.btn-secondary', '.btn'] },
    pill: { aliases: ['.pill'] },
    card: { aliases: ['.card'] },
    search: { aliases: ['.search'] },
    ctrl: { aliases: ['.ctrl'] },
    'nav-item': { aliases: ['.nav-item'], skip: ['disabled', 'loading'] }, // voce di navigazione: sempre attiva
  };
  const rules = parseCss(componentsCss);
  const has = (aliases, re) =>
    rules.some((r) => aliases.some((a) => r.selector.includes(a)) && re.test(r.selector));
  for (const [name, { aliases, skip = [] }] of Object.entries(states)) {
    it(`${name}: stati hover, active, selected, disabled, loading`, () => {
      // search non ha :active (il focus ne fa le veci) né aria-pressed (usa .is-selected)
      expect(has(aliases, /hover/), 'hover').toBe(true);
      if (name !== 'search') expect(has(aliases, /active/), 'active').toBe(true);
      expect(has(aliases, /aria-pressed|aria-current|is-selected/), 'selected').toBe(true);
      if (!skip.includes('disabled')) expect(has(aliases, /disabled/), 'disabled').toBe(true);
      if (!skip.includes('loading')) expect(has(aliases, /is-loading/), 'loading').toBe(true);
    });
  }
  it('esistono skeleton, spinner, conferma discreta, pannello lessicale e controlli del lettore', () => {
    for (const c of ['.skeleton', '.spinner', '.toast', '.lex-panel', '.player', '.ctrl--play']) {
      expect(componentsCss).toContain(c);
    }
  });
  it('lo stato selezionato non dipende solo dal colore (spunta o bordo spesso)', () => {
    expect(componentsCss).toContain('--icon-check');
    expect(componentsCss).toMatch(/is-selected[^{]*\{[^}]*border-width: var\(--border-width-2\)/);
  });
});
