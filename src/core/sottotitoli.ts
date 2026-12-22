// Trascrizioni: SRT, VTT, LRC, testo copiato da YouTube e testo semplice → righe con orario. Logica pura.
import { hasZh } from './pinyin.ts';

export interface RigaGrezza {
  testo: string;
  da?: number;
  a?: number;
  it?: string;
}
const T = /(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?/;
export function inMs(s: string): number | null {
  const m = T.exec(s);
  if (!m) return null;
  const f = m[4] ? Number(m[4].padEnd(3, '0')) : 0;
  return ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + f;
}
export const orario = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m % 60)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
};
const pulita = (s: string) =>
  s
    .replace(/<[^>]*>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

/** Riconosce il formato da solo. */
export function leggiTrascrizione(input: string): RigaGrezza[] {
  const testo = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!testo) return [];
  if (/-->/.test(testo)) return chiudi(daCue(testo));
  if (/^\s*\[\d+:\d+(?:[.:]\d+)?\]/m.test(testo)) return chiudi(daLrc(testo));
  const you = daYoutube(testo);
  if (you) return chiudi(you);
  return frasi(testo).map((t) => ({ testo: t }));
}

function daCue(testo: string): RigaGrezza[] {
  const out: RigaGrezza[] = [];
  for (const b of testo.split(/\n\s*\n/)) {
    const righe = b.split('\n');
    const i = righe.findIndex((r) => r.includes('-->'));
    if (i < 0) continue;
    const [da, a] = righe[i].split('-->').map(inMs);
    const corpo = righe
      .slice(i + 1)
      .map(pulita)
      .filter(Boolean);
    if (da === null || !corpo.length) continue;
    // Sottotitoli doppi: la riga cinese è il testo, l'altra la traduzione.
    const zh = corpo.filter(hasZh);
    const altre = corpo.filter((x) => !hasZh(x));
    const r: RigaGrezza = { testo: (zh.length ? zh : corpo).join(''), da, a: a ?? undefined };
    if (zh.length && altre.length) r.it = altre.join(' ');
    const p = out.at(-1);
    if (p && p.testo === r.testo && r.da! - (p.a ?? 0) < 200) p.a = r.a;
    else out.push(r);
  }
  return out;
}
function daLrc(testo: string): RigaGrezza[] {
  const spost = Number(/\[offset:\s*([+-]?\d+)\]/i.exec(testo)?.[1] ?? 0);
  const out: RigaGrezza[] = [];
  for (const riga of testo.split('\n')) {
    const tempi = [...riga.matchAll(/\[(\d+:\d+(?:[.:]\d+)?)\]/g)];
    const t = pulita(riga.replace(/\[[^\]]*\]/g, ''));
    for (const m of tempi) {
      const ms = inMs(m[1].replace(/^(\d+:\d+):/, '$1.'));
      if (ms !== null) out.push({ testo: t, da: Math.max(0, ms - spost) });
    }
  }
  out.sort((a, b) => a.da! - b.da!);
  // Le righe vuote segnano la fine della riga precedente.
  const piene: RigaGrezza[] = [];
  for (const r of out) {
    if (r.testo) piene.push(r);
    else if (piene.length && piene.at(-1)!.a === undefined) piene.at(-1)!.a = r.da;
  }
  return piene;
}
/** «0:05» e testo, sulla stessa riga o sulla successiva, anche con «5 secondi» in mezzo. */
function daYoutube(testo: string): RigaGrezza[] | null {
  const righe = testo
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean);
  const orari = righe.filter((r) => /^(?:\d+:)?\d{1,2}:\d{2}(?!\d)/.test(r)).length;
  if (orari < 2 || orari < righe.length * 0.25) return null;
  const out: RigaGrezza[] = [];
  for (const r of righe) {
    const m = /^((?:\d+:)?\d{1,2}:\d{2})(?!\d)\s*(.*)$/.exec(r);
    if (m) {
      const da = inMs(m[1]);
      if (da !== null) out.push({ testo: parlato(m[2]), da });
    } else if (out.length && parlato(r)) {
      const p = out.at(-1)!;
      p.testo += (p.testo && !hasZh(r) ? ' ' : '') + pulita(r);
    }
  }
  return out.filter((r) => r.testo);
}
/** Toglie la durata detta a parole che YouTube aggiunge («1 minuto e 5 secondi», «5 seconds», «5秒钟»). */
const parlato = (s: string): string =>
  pulita(s)
    .replace(
      /^(?:\d+\s*(?:ore|ora|hours?|minuti|minuto|minutes?|secondi|secondo|seconds?|小时|分钟|秒钟)[\s,]*(?:e\s+|and\s+)?)+/i,
      '',
    )
    .replace(/^\[[^\]]*\]$/, '')
    .trim();

function chiudi(r: RigaGrezza[]): RigaGrezza[] {
  r.forEach((x, i) => {
    const poi = r[i + 1]?.da;
    if (x.da === undefined) return;
    if (x.a === undefined || x.a <= x.da) x.a = poi ?? x.da + 5000;
    if (poi !== undefined && x.a > poi && poi > x.da) x.a = poi;
  });
  return r;
}
/** Divide un testo in frasi, tenendo la punteggiatura e le virgolette di chiusura. */
export function frasi(testo: string): string[] {
  return testo
    .split('\n')
    .flatMap(
      (r) => r.match(/[^。！？!?；;…]+(?:[。！？!?；;…]+[”’」』）)]*)?|[。！？!?；;…]+/g) ?? [],
    )
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
/** Riga attiva in un certo momento, -1 se nessuna. */
export function rigaA(righe: readonly { da?: number; a?: number }[], ms: number): number {
  let lo = 0;
  let hi = righe.length - 1;
  let ris = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if ((righe[m].da ?? Infinity) <= ms) {
      ris = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return ris;
}
