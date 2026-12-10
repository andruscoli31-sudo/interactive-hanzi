// Stato di navigazione e preferenze dell'app: logica pura, senza DOM (testata in tests/state.test.js).

export const AREAS = ['raccolte', 'feed', 'approfondimento'];
export const DEFAULT_AREA = 'feed';
export const LABELS = {
  raccolte: 'Raccolte',
  feed: 'Feed',
  approfondimento: 'Approfondimento',
};
export const APP_NAME = 'Interactive Hanzi';

/** Chiave nel dispositivo. La stessa stringa è nello script in <head> di index.html (test di coerenza). */
export const PINYIN_KEY = 'ih.pinyin';

/** '#feed' → 'feed'; hash sconosciuto o vuoto → null. */
export function areaFromHash(hash) {
  const h = String(hash ?? '')
    .replace(/^#/, '')
    .toLowerCase();
  return AREAS.includes(h) ? h : null;
}

/**
 * '#leggi/demo' → { area:'feed', contentId:'demo' }; '#leggi/demo@19000' aggiunge startMs (riapre al punto salvato);
 * '#impostazioni' → { area:'feed', view:'settings' }; altrimenti { area, contentId:null }.
 */
export function parseRoute(hash) {
  const h = String(hash ?? '');
  const m = /^#leggi\/([A-Za-z0-9_-]{1,64})(?:@(\d{1,9}))?$/.exec(h);
  if (m) return { area: 'feed', contentId: m[1], startMs: m[2] ? Number(m[2]) : null, view: null };
  const w = /^#parola\/([A-Za-z0-9_-]{8,64})$/.exec(h);
  if (w) return { area: 'raccolte', contentId: null, startMs: null, view: null, wordId: w[1] };
  if (h === '#impostazioni')
    return { area: 'feed', contentId: null, startMs: null, view: 'settings' };
  return { area: resolveArea(hash), contentId: null, startMs: null, view: null };
}

export function resolveArea(hash) {
  return areaFromHash(hash) ?? DEFAULT_AREA;
}

export function titleFor(area) {
  return `${LABELS[area]} · ${APP_NAME}`;
}

/**
 * Preferenze sul dispositivo. Il pinyin è visibile per default (studente A1–A2).
 * Se lo storage non è disponibile (modalità privata, quota) lo stato resta in memoria: nessun errore.
 */
export function createPrefs(storage) {
  let memory = null;
  const read = () => {
    try {
      return storage?.getItem(PINYIN_KEY) ?? null;
    } catch {
      return memory;
    }
  };
  const write = (value) => {
    memory = value;
    try {
      storage?.setItem(PINYIN_KEY, value);
    } catch {
      /* resta in memoria */
    }
  };
  return {
    getPinyin: () => (read() ?? memory) !== 'off',
    setPinyin(visible) {
      write(visible ? 'on' : 'off');
      return visible;
    },
    togglePinyin() {
      return this.setPinyin(!this.getPinyin());
    },
  };
}
