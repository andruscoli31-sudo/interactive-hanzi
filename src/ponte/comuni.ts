// Preferenze comuni alle due app (tema, pinyin, dimensione del testo, obiettivi), in localStorage. File IDENTICO nei due repository.
export interface Comuni {
  tema: 'system' | 'light' | 'dark';
  pinyin: boolean;
  /** Dimensione del testo in percentuale. */
  testo: number;
  /** Minuti di cinese vero al giorno. */
  minuti: number;
  /** Condividere le preferenze con l'altra app. */
  insieme: boolean;
  aggiornato: string;
}
export const CHIAVE_COMUNI = 'hanzi.comuni';
export const COMUNI_PREDEFINITE: Comuni = {
  tema: 'system',
  pinyin: true,
  testo: 100,
  minuti: 15,
  insieme: true,
  aggiornato: '1970-01-01T00:00:00.000Z',
};

export function pulisciComuni(x: unknown): Comuni {
  const r = (x && typeof x === 'object' ? x : {}) as Partial<Comuni>;
  const n = (v: unknown, a: number, b: number, d: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : d;
  const p = COMUNI_PREDEFINITE;
  return {
    tema: r.tema === 'light' || r.tema === 'dark' || r.tema === 'system' ? r.tema : p.tema,
    pinyin: typeof r.pinyin === 'boolean' ? r.pinyin : p.pinyin,
    testo: n(r.testo, 80, 150, p.testo),
    minuti: n(r.minuti, 0, 240, p.minuti),
    insieme: typeof r.insieme === 'boolean' ? r.insieme : p.insieme,
    aggiornato:
      typeof r.aggiornato === 'string' && !Number.isNaN(Date.parse(r.aggiornato))
        ? r.aggiornato
        : p.aggiornato,
  };
}
/** null = nessuna delle due app le ha ancora scritte. */
export function leggiComuni(): Comuni | null {
  try {
    const t = localStorage.getItem(CHIAVE_COMUNI);
    return t ? pulisciComuni(JSON.parse(t)) : null;
  } catch {
    return null;
  }
}
export function scriviComuni(parte: Partial<Comuni>): Comuni {
  const nuove = pulisciComuni({
    ...COMUNI_PREDEFINITE,
    ...leggiComuni(),
    ...parte,
    aggiornato: new Date().toISOString(),
  });
  try {
    localStorage.setItem(CHIAVE_COMUNI, JSON.stringify(nuove));
  } catch {
    /* memoria non disponibile */
  }
  return nuove;
}
/** Avvisa quando l'altra app, aperta in un'altra scheda, cambia le preferenze. */
export function ascoltaComuni(f: (c: Comuni) => void): () => void {
  const h = (e: StorageEvent) => {
    if (e.key !== CHIAVE_COMUNI) return;
    const c = leggiComuni();
    if (c) f(c);
  };
  window.addEventListener('storage', h);
  return () => window.removeEventListener('storage', h);
}
