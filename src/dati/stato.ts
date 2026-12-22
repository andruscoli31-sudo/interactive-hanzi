// Stato condiviso dell'app: impostazioni, preferenze comuni con Studio, archivio e ponte. Un solo punto di scrittura.
import { useSyncExternalStore } from 'react';
import { Ponte } from '../ponte/deposito';
import {
  ascoltaComuni,
  COMUNI_PREDEFINITE,
  leggiComuni,
  pulisciComuni,
  scriviComuni,
} from '../ponte/comuni';
import type { Comuni } from '../ponte/comuni';
import { InteractiveDb } from './db';
import { FUORI_PROFILO, PREDEFINITE, pulisci } from './impostazioni';
import type { Impostazioni, Profilo } from './impostazioni';

export const db = new InteractiveDb();
export const ponte = new Ponte();

/** Contenitore minimo: valore, ascolto, aggiornamento. */
export function crea<T>(iniziale: T) {
  let v = iniziale;
  const s = new Set<() => void>();
  return {
    get: () => v,
    set(n: T) {
      if (Object.is(n, v)) return;
      v = n;
      s.forEach((f) => f());
    },
    ascolta(f: () => void) {
      s.add(f);
      return () => s.delete(f);
    },
  };
}
export type Deposito<T> = ReturnType<typeof crea<T>>;
export const useDeposito = <T>(d: Deposito<T>): T =>
  useSyncExternalStore(
    (f) => {
      const via = d.ascolta(f);
      return () => void via();
    },
    d.get,
    d.get,
  );

const CHIAVE = 'ih2.impostazioni';
const CHIAVE_PROFILI = 'ih2.profili';
const CHIAVE_MIE = 'ih2.comuni';
const leggi = (k: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null');
  } catch {
    return null;
  }
};
const scrivi = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* memoria piena o non disponibile: resta il valore di questa sessione */
  }
};

export const impostazioni = crea<Impostazioni>(pulisci(leggi(CHIAVE)));
export const profili = crea<Profilo[]>((leggi(CHIAVE_PROFILI) as Profilo[] | null) ?? []);
export const comuni = crea<Comuni>(comuniIniziali());

function comuniIniziali(): Comuni {
  const c = leggiComuni();
  if (c?.insieme === false)
    return pulisciComuni({ ...(leggi(CHIAVE_MIE) as object), insieme: false });
  return c ?? COMUNI_PREDEFINITE;
}
ascoltaComuni(() => {
  comuni.set(comuniIniziali());
  applicaAspetto();
});

export const useImpostazioni = (): Impostazioni => useDeposito(impostazioni);
export const useComuni = (): Comuni => useDeposito(comuni);

function copiaNelDb() {
  void db.preferenze
    .put({
      id: 'interactive',
      dati: { impostazioni: impostazioni.get(), profili: profili.get() },
      aggiornato: new Date().toISOString(),
    })
    .catch(() => undefined);
}
export function cambia(parte: Partial<Impostazioni>): void {
  impostazioni.set(pulisci({ ...impostazioni.get(), ...parte }));
  scrivi(CHIAVE, impostazioni.get());
  applicaAspetto();
  copiaNelDb();
}
export function cambiaComuni(parte: Partial<Comuni>): void {
  const nuove = { ...comuni.get(), ...parte };
  if (nuove.insieme) comuni.set(scriviComuni(nuove));
  else {
    scriviComuni({ insieme: false });
    scrivi(CHIAVE_MIE, nuove);
    comuni.set(pulisciComuni(nuove));
  }
  applicaAspetto();
}
export function salvaProfili(p: Profilo[]): void {
  profili.set(p);
  scrivi(CHIAVE_PROFILI, p);
  copiaNelDb();
}
export function applicaProfilo(p: Profilo): void {
  const v = { ...p.valori };
  for (const k of FUORI_PROFILO) delete v[k];
  cambia(v);
}
export function ripristina(chiavi: readonly (keyof Impostazioni)[]): void {
  cambia(
    Object.fromEntries(
      chiavi.map((k) => [k, structuredClone(PREDEFINITE[k])]),
    ) as Partial<Impostazioni>,
  );
}
/** Impostazioni arrivate da un altro dispositivo. */
export async function rileggiDalDb(): Promise<void> {
  const r = await db.preferenze.get('interactive');
  const d = r?.dati as { impostazioni?: unknown; profili?: Profilo[] } | undefined;
  if (!d) return;
  impostazioni.set(pulisci(d.impostazioni));
  scrivi(CHIAVE, impostazioni.get());
  if (Array.isArray(d.profili)) {
    profili.set(d.profili);
    scrivi(CHIAVE_PROFILI, d.profili);
  }
  applicaAspetto();
}

export function applicaAspetto(): void {
  if (typeof document === 'undefined') return;
  const i = impostazioni.get();
  const c = comuni.get();
  const r = document.documentElement;
  const scuro =
    c.tema === 'dark' ||
    (c.tema === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  r.dataset.tema = scuro ? 'scuro' : 'chiaro';
  r.dataset.colore = i.colore;
  r.dataset.carattere = i.carattere;
  r.dataset.densita = i.densita;
  r.dataset.animazioni = i.animazioni ? 'si' : 'no';
  r.style.fontSize = `${c.testo}%`;
  r.style.setProperty('--corpo', `${i.corpo / 16}rem`);
  r.style.setProperty('--interlinea', String(i.interlinea));
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(r).getPropertyValue('--fondo').trim());
}
if (typeof matchMedia !== 'undefined')
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applicaAspetto);
