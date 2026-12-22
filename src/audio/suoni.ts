// Suoni d'interfaccia sintetizzati (Web Audio): porcellana, corda pizzicata, campana. Originali, nessun file, funzionano offline.
import { impostazioni } from '../dati/stato';

export type Suono =
  'tocco' | 'apri' | 'indietro' | 'salva' | 'invia' | 'traguardo' | 'giusto' | 'sbagliato';
interface Nota {
  f: number;
  t: number;
  d: number;
  g: number;
  /** Timbro: tazza di porcellana, corda di guqin, campanella. */
  v: 'tazza' | 'corda' | 'campana';
}
// Scala pentatonica di re: re mi fa# la si.
const RICETTE: Record<Suono, Nota[]> = {
  tocco: [{ f: 1760, t: 0, d: 0.07, g: 0.05, v: 'tazza' }],
  apri: [
    { f: 293.7, t: 0, d: 0.7, g: 0.1, v: 'corda' },
    { f: 440, t: 0.09, d: 0.8, g: 0.08, v: 'corda' },
  ],
  indietro: [{ f: 220, t: 0, d: 0.35, g: 0.08, v: 'corda' }],
  salva: [
    { f: 1480, t: 0, d: 0.22, g: 0.07, v: 'tazza' },
    { f: 1975, t: 0.08, d: 0.3, g: 0.06, v: 'tazza' },
  ],
  invia: [
    { f: 293.7, t: 0, d: 0.5, g: 0.09, v: 'corda' },
    { f: 370, t: 0.08, d: 0.5, g: 0.08, v: 'corda' },
    { f: 587.3, t: 0.16, d: 0.9, g: 0.08, v: 'corda' },
    { f: 1760, t: 0.26, d: 0.5, g: 0.035, v: 'tazza' },
  ],
  traguardo: [
    { f: 440, t: 0, d: 1.6, g: 0.07, v: 'campana' },
    { f: 587.3, t: 0.22, d: 1.6, g: 0.07, v: 'campana' },
    { f: 740, t: 0.44, d: 2.2, g: 0.06, v: 'campana' },
  ],
  giusto: [
    { f: 587.3, t: 0, d: 0.4, g: 0.08, v: 'corda' },
    { f: 880, t: 0.1, d: 0.6, g: 0.07, v: 'corda' },
  ],
  sbagliato: [{ f: 146.8, t: 0, d: 0.5, g: 0.1, v: 'corda' }],
};
const PARZIALI = {
  tazza: [
    [1, 1],
    [2.76, 0.35],
    [5.4, 0.12],
  ],
  corda: [
    [1, 1],
    [2, 0.45],
    [3, 0.22],
    [4, 0.1],
  ],
  campana: [
    [1, 1],
    [2.01, 0.5],
    [2.98, 0.25],
    [4.2, 0.12],
  ],
} as const;

let ctx: AudioContext | null = null;
export function suona(nome: Suono): void {
  const i = impostazioni.get();
  if (!i.suoni || !i.volInterfaccia || typeof AudioContext === 'undefined') return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const c = ctx;
    const vol = i.volInterfaccia / 70;
    for (const n of RICETTE[nome]) {
      const t0 = c.currentTime + n.t;
      for (const [m, g] of PARZIALI[n.v]) {
        const o = c.createOscillator();
        const e = c.createGain();
        o.frequency.setValueAtTime(n.f * m * (n.v === 'corda' ? 1.012 : 1), t0);
        if (n.v === 'corda') o.frequency.exponentialRampToValueAtTime(n.f * m, t0 + 0.06);
        const d = n.d / Math.sqrt(m);
        e.gain.setValueAtTime(0, t0);
        e.gain.linearRampToValueAtTime(n.g * g * vol, t0 + 0.004);
        e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(e).connect(c.destination);
        o.start(t0);
        o.stop(t0 + d + 0.02);
      }
    }
  } catch {
    /* senza audio l'app funziona lo stesso */
  }
}
