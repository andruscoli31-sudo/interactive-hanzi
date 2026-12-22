// Contrasto WCAG AA dei cinque temi, di giorno e di notte.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLORI } from '../dati/impostazioni';

const css = readFileSync('src/stile/colori.css', 'utf8');
const blocchi = new Map(
  [...css.matchAll(/(:root[^{]*)\{([^}]*)\}/g)].map((m) => [
    m[1].trim(),
    Object.fromEntries(
      [...m[2].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((x) => [x[1], x[2]]),
    ),
  ]),
);
const lum = (h: string) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrasto = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const COPPIE: [string, string][] = [
  ['testo', 'fondo'],
  ['testo', 'carta'],
  ['testo', 'rialzo'],
  ['testo2', 'fondo'],
  ['testo2', 'carta'],
  ['accento', 'fondo'],
  ['accento', 'carta'],
  ['su-insegna', 'insegna'],
  ['su-cachi', 'cachi'],
  ['errore', 'fondo'],
  ['t1', 'fondo'],
  ['t2', 'fondo'],
  ['t3', 'fondo'],
  ['t4', 'fondo'],
  ['t5', 'fondo'],
];
describe('contrasto dei colori', () => {
  for (const c of Object.keys(COLORI)) {
    for (const scuro of [false, true]) {
      it(`${c} ${scuro ? 'di notte' : 'di giorno'}`, () => {
        const v = {
          ...blocchi.get(':root'),
          ...blocchi.get(`:root[data-colore='${c}']`),
          ...(scuro
            ? {
                ...blocchi.get(":root[data-tema='scuro']"),
                ...blocchi.get(`:root[data-tema='scuro'][data-colore='${c}']`),
              }
            : {}),
        };
        for (const [a, b] of COPPIE)
          expect(contrasto(v[a], v[b]), `${a} su ${b}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
