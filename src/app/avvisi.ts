// Avvisi brevi in basso ed eventi del percorso guidato.
import { crea } from '../dati/stato';

export interface Avviso {
  testo: string;
  azione?: { nome: string; fai: () => void };
}
export const avviso = crea<Avviso | null>(null);
let t: ReturnType<typeof setTimeout> | undefined;
export function avvisa(testo: string, azione?: Avviso['azione']): void {
  avviso.set({ testo, azione });
  clearTimeout(t);
  t = setTimeout(() => avviso.set(null), azione ? 7000 : 3500);
}
export const errore = (e: unknown): void =>
  avvisa(e instanceof Error ? e.message : 'Qualcosa non ha funzionato. Riprova.');

export type Evento = 'parola' | 'inviata' | 'riproduci' | 'traduzione';
const ascolti = new Set<(e: Evento) => void>();
export const successo = (e: Evento): void => ascolti.forEach((f) => f(e));
export function quando(f: (e: Evento) => void): () => void {
  ascolti.add(f);
  return () => void ascolti.delete(f);
}
