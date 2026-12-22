// Sincronizzazione tra dispositivi: i dati di Interactive e quelli del ponte. Parte da sola quando si è entrati e c'è rete.
import { idDispositivo } from '../ponte/deposito';
import { MotoreSincro, portaDexie, SincroFerma } from '../ponte/sincro';
import { remotoSupabase, ServerDaPreparare } from '../ponte/remoto';
import { SINCRONIZZATE } from '../dati/db';
import { crea, db, ponte, rileggiDalDb } from '../dati/stato';
import { sessione, supabase } from './accesso';

export interface StatoSincro {
  fase:
    | 'spenta'
    | 'in corso'
    | 'fatta'
    | 'server'
    | 'altro-utente'
    | 'eliminazioni'
    | 'errore'
    | 'offline';
  ultima: string | null;
  dettaglio?: string;
}
export const sincro = crea<StatoSincro>({
  fase: 'spenta',
  ultima: localStorage.getItem('ih2.ultimaSincro'),
});

const TAVOLE_PONTE = {
  arrivi: { data: 'creatoIl' },
  ricevute: { data: 'il' },
  giornate: {},
};
let motori: MotoreSincro[] | null = null;
export const iMotori = (): MotoreSincro[] =>
  (motori ??= [
    new MotoreSincro(
      portaDexie('ponte', ponte.db, TAVOLE_PONTE, () => ponte.avvisa()),
      remotoSupabase(supabase),
      idDispositivo(),
    ),
    new MotoreSincro(
      portaDexie('interactive', db, SINCRONIZZATE, () => void rileggiDalDb()),
      remotoSupabase(supabase),
      idDispositivo(),
    ),
  ]);

let riprova = false;
export async function sincronizza(eliminaTutto = false): Promise<void> {
  if (!sessione.get()) return sincro.set({ ...sincro.get(), fase: 'spenta' });
  if (!navigator.onLine) return sincro.set({ ...sincro.get(), fase: 'offline' });
  if (sincro.get().fase === 'in corso') {
    riprova = true;
    return;
  }
  sincro.set({ ...sincro.get(), fase: 'in corso' });
  try {
    // Un solo giro alla volta anche con più schede aperte.
    const giro = async () => {
      for (const m of iMotori()) await m.sincronizza({ eliminaTutto });
    };
    if (navigator.locks) await navigator.locks.request('hanzi-sincro', giro);
    else await giro();
    const ultima = new Date().toISOString();
    localStorage.setItem('ih2.ultimaSincro', ultima);
    sincro.set({ fase: 'fatta', ultima });
  } catch (e) {
    const fase =
      e instanceof ServerDaPreparare
        ? 'server'
        : e instanceof SincroFerma && e.motivo === 'altro-utente'
          ? 'altro-utente'
          : e instanceof SincroFerma && e.motivo === 'troppe-eliminazioni'
            ? 'eliminazioni'
            : 'errore';
    sincro.set({ ...sincro.get(), fase, dettaglio: (e as Error).message });
  }
  if (riprova) {
    riprova = false;
    void sincronizza();
  }
}
export async function cambiaAccount(): Promise<void> {
  for (const m of iMotori()) await m.scollega();
  await sincronizza();
}
export function avviaSincro(): void {
  let t: ReturnType<typeof setTimeout> | undefined;
  let fatta = 0;
  // Mentre si guarda un video la posizione cambia di continuo: al massimo un giro ogni 20 secondi.
  const presto = (ms = 4000) => {
    clearTimeout(t);
    t = setTimeout(
      () => {
        fatta = Date.now();
        void sincronizza();
      },
      Math.max(ms, fatta + 20000 - Date.now()),
    );
  };
  sessione.ascolta(() => presto(500));
  ponte.ascolta(() => presto());
  for (const nome of Object.keys(SINCRONIZZATE)) {
    db.table(nome).hook('creating', () => presto());
    db.table(nome).hook('updating', () => presto());
    db.table(nome).hook('deleting', () => presto());
  }
  addEventListener('online', () => presto(500));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') presto(800);
  });
  setInterval(() => document.visibilityState === 'visible' && presto(0), 5 * 60_000);
}
