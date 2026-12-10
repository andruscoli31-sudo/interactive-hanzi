// Uso offline (PARTE 11): registra il service worker, tiene lo stato (rete, aggiornamento, cache) e lo espone all'interfaccia.
// Nell'app Android i file sono già nel pacchetto: nessun service worker, ma lo stato della rete resta. Test: tests/offline-client.test.js.
export function createOffline({ win, native = false, swUrl = './sw.js' }) {
  const nav = win.navigator;
  const listeners = new Set();
  const state = {
    supported: !native && 'serviceWorker' in nav,
    native,
    online: nav.onLine !== false,
    updateReady: false,
    progress: null, // {done,total} durante «Prepara»
    message: '',
  };
  let waiting = null;
  const emit = () => listeners.forEach((fn) => fn({ ...state }));
  const set = (patch) => {
    Object.assign(state, patch);
    emit();
  };

  win.addEventListener('online', () => set({ online: true }));
  win.addEventListener('offline', () => set({ online: false }));

  function track(reg) {
    const check = (w) => {
      if (w && w.state === 'installed' && nav.serviceWorker.controller) {
        waiting = w;
        set({ updateReady: true });
      }
    };
    if (reg.waiting) check(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => check(w));
    });
  }

  const api = {
    state: () => ({ ...state }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async start() {
      if (!state.supported) return false;
      nav.serviceWorker.addEventListener('message', (e) => {
        const m = e.data ?? {};
        if (m.type === 'PROGRESS') set({ progress: { done: m.done, total: m.total } });
        else if (m.type === 'PREPARED')
          set({ progress: null, message: 'Tutto salvato: l’app funziona anche senza rete.' });
        else if (m.type === 'PREPARE_ERROR')
          set({
            progress: null,
            message: `Download non completato: ${m.message}. Riprova con la rete attiva.`,
          });
        else if (m.type === 'CLEARED') set({ progress: null, message: 'Cache svuotata.' });
      });
      // Una nuova versione sostituisce la vecchia solo con il consenso dell'utente: a pagina ricaricata.
      let reloading = false;
      nav.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading || !waiting) return;
        reloading = true;
        win.location.reload();
      });
      try {
        track(await nav.serviceWorker.register(swUrl));
        return true;
      } catch {
        set({ supported: false, message: 'Uso offline non disponibile in questo browser.' });
        return false;
      }
    },
    /** Stato della cache dal service worker (null se non attivo). */
    status() {
      const ctl = nav.serviceWorker?.controller;
      if (!ctl) return Promise.resolve(null);
      return new Promise((resolve) => {
        const ch = new win.MessageChannel();
        const t = win.setTimeout(() => resolve(null), 3000);
        ch.port1.onmessage = (e) => {
          win.clearTimeout(t);
          resolve(e.data);
        };
        ctl.postMessage({ type: 'STATUS' }, [ch.port2]);
      });
    },
    prepare() {
      const ctl = nav.serviceWorker?.controller;
      if (!ctl) {
        set({
          message:
            'Il servizio offline si attiva al prossimo avvio dell’app: ricarica la pagina e riprova.',
        });
        return false;
      }
      if (!state.online) {
        set({ message: 'Serve la rete per scaricare i file: riprova quando sei online.' });
        return false;
      }
      set({ progress: { done: 0, total: 1 }, message: '' });
      ctl.postMessage({ type: 'PREPARE' });
      return true;
    },
    clear() {
      nav.serviceWorker?.controller?.postMessage({ type: 'CLEAR' });
    },
    applyUpdate() {
      if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
    },
    async storageEstimate() {
      try {
        const e = await nav.storage?.estimate?.();
        return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
      } catch {
        return null;
      }
    },
  };
  return api;
}

/** Testo breve per «x MB». */
export function formatMB(bytes) {
  return `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0).replace('.', ',')} MB`;
}
