// Livello HSK 3.0 di un testo e percentuale di parole conosciute. Logica pura.
import type { Parola } from './annota.ts';

/** parola → livello HSK 3.0 (7 = fascia 7-9). */
export type IndiceHsk = ReadonlyMap<string, number>;
export type StatoParola = 'consolidata' | 'studio' | 'bozza' | 'nuova';

/** Livello di una parola: dalla lista, altrimenti il più alto dei suoi caratteri; 8 = fuori lista. */
export function livelloParola(w: string, hsk: IndiceHsk): number {
  const l = hsk.get(w);
  if (l) return l;
  const c = [...w].map((x) => hsk.get(x) ?? 8);
  return c.length > 1 ? Math.max(...c) : 8;
}

/** Il livello più basso con cui si capisce almeno la quota indicata delle parole (parole ripetute contate). */
export function livelloTesto(parole: readonly Parola[], hsk: IndiceHsk, quota = 0.85): number {
  const zh = parole.filter((p) => p.p.length);
  if (!zh.length) return 0;
  const n = new Array<number>(9).fill(0);
  for (const p of zh) n[livelloParola(p.t, hsk)]++;
  let sum = 0;
  for (let l = 1; l <= 7; l++) {
    sum += n[l];
    if (sum / zh.length >= quota) return l;
  }
  return 7;
}

export interface Copertura {
  totale: number;
  note: number;
  percento: number;
  daStudiare: string[];
}

/** Quante parole diverse del testo sono già conosciute (consolidate o in studio, o di livello inferiore al proprio). */
export function copertura(
  parole: readonly Parola[],
  stato: (w: string) => StatoParola,
  hsk: IndiceHsk,
  mioLivello: number,
): Copertura {
  const uniche = [...new Set(parole.filter((p) => p.p.length).map((p) => p.t))];
  const ignote = uniche.filter((w) => {
    const s = stato(w);
    return !(s === 'consolidata' || s === 'studio' || livelloParola(w, hsk) < mioLivello);
  });
  const note = uniche.length - ignote.length;
  return {
    totale: uniche.length,
    note,
    percento: uniche.length ? Math.round((note / uniche.length) * 100) : 0,
    daStudiare: ignote,
  };
}

export const nomeLivello = (l: number): string =>
  l <= 0 ? '—' : l >= 7 ? 'HSK\u00a07–9' : `HSK\u00a0${l}`;
