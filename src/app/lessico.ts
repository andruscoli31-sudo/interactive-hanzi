// Accesso al dizionario e alla divisione in parole, che lavorano in un worker.
import type { Parola } from '../core/annota.ts';
import type { Voce } from '../core/dizionario.ts';
import type { IndiceHsk } from '../core/livello.ts';
import type { Domanda } from './lessico.worker.ts';

let w: Worker | null = null;
let n = 0;
const attese = new Map<number, { ok: (x: unknown) => void; no: (e: Error) => void }>();
function chiedi<T>(d: Domanda): Promise<T> {
  if (!w) {
    w = new Worker(new URL('./lessico.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ n: number; r?: unknown; errore?: string }>) => {
      const a = attese.get(e.data.n);
      attese.delete(e.data.n);
      if (e.data.errore) a?.no(new Error(e.data.errore));
      else a?.ok(e.data.r);
    };
  }
  return new Promise<T>((ok, no) => {
    attese.set(++n, { ok: ok as (x: unknown) => void, no });
    w!.postMessage({ n, d });
  });
}
export interface Significati {
  intera: Voce[];
  caratteri: { c: string; voci: Voce[] }[];
}
export const annota = (testi: string[]): Promise<Parola[][]> => chiedi({ cosa: 'annota', testi });
export const vociDi = (parola: string): Promise<Significati> => chiedi({ cosa: 'voci', parola });
export const cercaNelDizionario = (testo: string): Promise<Voce[]> =>
  chiedi({ cosa: 'cerca', testo });

let hsk: Promise<IndiceHsk> | null = null;
export const indiceHsk = (): Promise<IndiceHsk> =>
  (hsk ??= fetch(`${import.meta.env.BASE_URL}dict/hsk.json`)
    .then((r) => r.json() as Promise<Record<string, string[]>>)
    .then(
      (o) => new Map(Object.entries(o).flatMap(([l, p]) => p.map((x) => [x, Number(l)] as const))),
    )
    .catch(() => {
      hsk = null;
      return new Map<string, number>();
    }));
