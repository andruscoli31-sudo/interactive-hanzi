// Coordinatore della sincronizzazione: un giro alla volta, mai in parallelo; riparte da solo all'avvio,
// dopo una modifica (con pausa), al ritorno della rete. Senza accesso all'account non fa nulla e lo dichiara.
import { createRestRemote } from './rest.js';
import { createSyncState, syncLibrary } from './engine.js';
import { fetchHanziPayload, importHanzi } from './hanzi-import.js';
import { explainSyncError } from './reasons.js';

const DEBOUNCE_MS = 4000;

export function createSyncService({ repo, auth, config, storage, fetchFn, doc, win, onStatus }) {
  let running = null;
  let timer = null;
  let quiet = false; // l'evento lanciato dopo un giro non ne programma un altro
  let last = null; // ultimo riepilogo
  const remote = createRestRemote({
    baseUrl: config.supabaseUrl,
    anonKey: config.anonKey,
    getToken: () => auth.getToken(),
    fetchFn,
  });
  const notify = () => onStatus?.(status());
  const state = () => createSyncState(storage, auth.getSession()?.userId ?? null);

  function status() {
    const s = auth.getSession();
    const st = createSyncState(storage, s?.userId ?? null).data;
    return {
      configured: auth.available(),
      signedIn: Boolean(s),
      email: s?.email ?? '',
      running: Boolean(running),
      lastAt: st.lastAt ?? null,
      lastError: st.lastError ?? null,
      lastReason: explainSyncError(st.lastError),
      conflicts: st.conflicts?.length ?? 0,
      summary: last,
    };
  }

  async function run() {
    if (running) return running;
    const s = auth.getSession();
    if (!s) return null;
    if (win.navigator?.onLine === false) {
      const st = state();
      st.data.lastError = 'Offline: la sincronizzazione riprende quando torna la rete.';
      st.commit();
      last = { errors: [st.data.lastError] };
      notify();
      return last;
    }
    running = (async () => {
      notify();
      try {
        await auth.getToken();
        const st = state();
        last = await syncLibrary({ repo, remote, state: st, userId: s.userId });
        if (!last.errors.length && (last.pulled || last.remapped)) {
          quiet = true;
          doc?.dispatchEvent(new win.CustomEvent('ih:library-changed'));
          quiet = false;
        }
      } catch (e) {
        const st = state();
        st.data.lastError = e.message;
        st.commit();
        last = { errors: [e.message] };
      } finally {
        running = null;
        notify();
      }
      return last;
    })();
    return running;
  }

  const later = () => {
    if (!auth.getSession()) return;
    win.clearTimeout(timer);
    timer = win.setTimeout(run, DEBOUNCE_MS);
  };

  return {
    status,
    run,
    /** true se il motore ha già scritto nel database questa versione della riga (usato per «Sincronizzata»). */
    isSynced: (table, row) =>
      Boolean(auth.getSession()) && state().data.synced[`${table}:${row.id}`] === row.updated_at,
    start() {
      // Un salvataggio locale (ih:library-changed lanciato dall'interfaccia) programma un giro.
      doc?.addEventListener('ih:library-changed', () => {
        if (!running && !quiet) later();
      });
      win.addEventListener?.('online', later);
      auth.onChange(() => {
        notify();
        later();
      });
      later();
    },
    /** Tappa 1: copia vocabolario e bozze di Hanzi SRS nell'archivio, poi sincronizza. */
    async importFromHanzi() {
      const s = auth.getSession();
      if (!s) throw new Error('Accedi all’account per importare da Hanzi SRS.');
      const payload = await fetchHanziPayload({
        baseUrl: config.supabaseUrl,
        anonKey: config.anonKey,
        getToken: () => auth.getToken(),
        userId: s.userId,
        fetchFn,
      });
      if (!payload) throw new Error('Nessun dato di Hanzi SRS trovato per questo account.');
      const sum = importHanzi(repo, payload);
      await run();
      return sum;
    },
  };
}
