// Agganci React: letture vive dal database, stati delle parole in Studio, contesto dei consigli, indice HSK.
import { liveQuery } from 'dexie';
import { useEffect, useMemo, useState } from 'react';
import type { StatoLemma } from '../ponte/contratto';
import type { Contesto } from '../core/consigli';
import type { IndiceHsk } from '../core/livello';
import { crea, db, ponte, useDeposito, useImpostazioni } from '../dati/stato';
import { indiceHsk } from './lessico';

/** Valore che si aggiorna da solo quando cambiano i dati letti. */
export function useVivo<T>(f: () => Promise<T>, dip: unknown[], iniziale: T): T {
  const [v, setV] = useState<T>(iniziale);
  useEffect(() => {
    const s = liveQuery(f).subscribe({ next: setV, error: () => undefined });
    // L'altra app scrive da un'altra scheda: oltre agli avvisi di Dexie si ascolta il ponte.
    const via = ponte.ascolta(() => void f().then(setV, () => undefined));
    return () => {
      s.unsubscribe();
      via();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- le dipendenze sono quelle dichiarate da chi chiama
  }, dip);
  return v;
}
export const stati = crea<ReadonlyMap<string, StatoLemma>>(new Map());
const hsk = crea<IndiceHsk>(new Map());
export async function caricaStati(): Promise<void> {
  const r = await ponte.db.stati.toArray().catch(() => []);
  stati.set(new Map(r.map((s) => [s.zh, s])));
}
export function avviaStati(): void {
  void caricaStati();
  ponte.ascolta(() => void caricaStati());
  document.addEventListener(
    'visibilitychange',
    () => document.visibilityState === 'visible' && void caricaStati(),
  );
  void indiceHsk().then((h) => hsk.set(h));
}
export const useStati = () => useDeposito(stati);
export const useHsk = () => useDeposito(hsk);

export function useContesto(): Contesto {
  const i = useImpostazioni();
  const s = useStati();
  const h = useHsk();
  const progressi = useVivo(() => db.progressi.toArray(), [], []);
  const [adesso] = useState(() => Date.now());
  return useMemo(
    () => ({
      livello: i.livello,
      interessi: i.interessi,
      stati: s,
      hsk: h,
      progressi: new Map(progressi.map((p) => [p.id, p])),
      adesso,
    }),
    [i.livello, i.interessi, s, h, progressi, adesso],
  );
}
