// Consigli: punteggio trasparente, con i motivi da mostrare. Logica pura, nessun servizio esterno.
import type { Contenuto, Progresso } from '../dati/tipi.ts';
import type { StatoLemma } from '../ponte/contratto.ts';
import { copertura } from './livello.ts';
import type { IndiceHsk, StatoParola } from './livello.ts';

export interface Contesto {
  livello: number;
  interessi: readonly string[];
  stati: ReadonlyMap<string, StatoLemma>;
  hsk: IndiceHsk;
  progressi: ReadonlyMap<string, Progresso>;
  adesso: number;
}
export interface Consiglio {
  c: Contenuto;
  punti: number;
  motivi: string[];
  percento: number;
  parole: string[];
}
const CEFR: Record<string, number> = { A1: 1.5, A2: 3, B1: 4, B2: 5.5, C1: 7 };
/** Livello HSK centrale di una fonte descritta come «A1–B2». */
export function livelloFonte(f: string | undefined): number {
  const p = (f ?? '')
    .split(/[–-]/)
    .map((x) => CEFR[x.trim()])
    .filter(Boolean);
  return p.length ? p.reduce((a, b) => a + b, 0) / p.length : 5;
}
export const statoDi =
  (stati: ReadonlyMap<string, StatoLemma>) =>
  (w: string): StatoParola =>
    stati.get(w)?.stato ?? 'nuova';
const GIORNO = 86400000;

export function valuta(c: Contenuto, x: Contesto): Consiglio {
  const parole = [...c.titolo, ...c.estratto];
  const cop = copertura(parole, statoDi(x.stati), x.hsk, x.livello);
  const motivi: string[] = [];
  let punti = 0;
  const uniche = [...new Set(parole.filter((p) => p.p.length).map((p) => p.t))];
  const deboli = uniche.filter((w) => x.stati.get(w)?.debole);
  const oggi = uniche.filter((w) => {
    const s = x.stati.get(w)?.scadenza;
    return s && Date.parse(s) <= x.adesso;
  });
  const studio = uniche.filter((w) => x.stati.get(w)?.stato === 'studio' && w.length > 1);
  if (deboli.length) {
    punti += 5 * Math.min(2, deboli.length);
    motivi.push(
      `Con ${deboli.slice(0, 3).join('、')}, difficil${deboli.length > 1 ? 'i' : 'e'} per te`,
    );
  }
  if (oggi.length) {
    punti += 3 * Math.min(2, oggi.length);
    if (!deboli.length) motivi.push(`Con ${oggi.slice(0, 3).join('、')}, da ripassare oggi`);
  }
  if (studio.length && !motivi.length) {
    punti += 2;
    motivi.push(`Con ${studio.slice(0, 3).join('、')}, che stai studiando`);
  }
  if (x.interessi.includes(c.tema)) {
    punti += 4;
    motivi.push('È tra i tuoi interessi');
  }
  // Le fonti per studenti e i testi dell'app hanno un livello affidabile; per il resto conta quanto si capisce.
  const l = c.livello || 5;
  const distanza = Math.abs(l - x.livello);
  punti += Math.max(-4, 4 - distanza * (c.studenti ? 1.5 : 1));
  if (distanza <= 1 && c.livello) motivi.push('È al tuo livello');
  if (cop.totale > 2) punti += cop.percento / 25;
  const eta = (x.adesso - Date.parse(c.quando)) / GIORNO;
  const senzaTempo = ['lettura', 'poesia', 'chengyu', 'classico'].includes(c.tipo);
  if (!senzaTempo) {
    punti += eta < 2 ? 2 : eta < 7 ? 1 : eta > 90 ? -1 : 0;
    if (eta < 2 && motivi.length < 2) motivi.push('È appena uscito');
  }
  if (!c.titolo.some((p) => p.p.length)) punti -= 3;
  if (c.soloFuori) punti -= 2;
  const p = x.progressi.get(c.id);
  if (p) punti -= p.finito ? 12 : 5;
  return {
    c,
    punti,
    motivi: motivi.slice(0, 2),
    percento: cop.percento,
    parole: [...new Set([...deboli, ...oggi, ...studio])].slice(0, 5),
  };
}
/** I migliori, senza più di `perFonte` voci della stessa fonte e con una piccola variazione che cambia ogni giorno. */
export function consiglia(
  tutti: readonly Contenuto[],
  x: Contesto,
  n: number,
  perFonte = 1,
): Consiglio[] {
  const giorno = Math.floor(x.adesso / GIORNO);
  const caso = (s: string) => {
    let h = giorno;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    return ((h >>> 0) % 1000) / 1000;
  };
  const conta = new Map<string, number>();
  return tutti
    .map((c) => valuta(c, x))
    .map((r) => ({ r, k: r.punti + caso(r.c.id) * 2.5 }))
    .sort((a, b) => b.k - a.k)
    .filter(({ r }) => {
      const k = conta.get(r.c.fonteId) ?? 0;
      if (k >= perFonte) return false;
      conta.set(r.c.fonteId, k + 1);
      return true;
    })
    .slice(0, n)
    .map(({ r }) => r);
}
