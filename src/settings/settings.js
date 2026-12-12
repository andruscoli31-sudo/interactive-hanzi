// Impostazioni dell'app: schema, valori predefiniti, normalizzazione e applicazione al documento.
// Si salvano nel dispositivo (localStorage 'ih.settings') e, con un account collegato, nel database
// (tabella user_settings, src/settings/remote.js). Logica pura, testata in tests/settings.test.js.

export const SETTINGS_KEY = 'ih.settings';
export const SCHEMA_VERSION = 1;

export const THEMES = ['dark', 'light', 'system'];
export const ACCENTS = ['lime', 'cyan', 'violet', 'pink'];
export const TEXT_SIZES = ['sm', 'md', 'lg', 'xl'];
export const TRANSCRIPT_SIZES = ['sm', 'md', 'lg'];
export const RATES = [0.5, 0.75, 1, 1.25, 1.5];
export const CONTENT_TYPES = ['video', 'music', 'news', 'text', 'blog', 'other'];
// Giorni in cui un contenuto già aperto non ricompare nel feed principale (src/feed/rotation.js).
export const COOLDOWN_CHOICES = [3, 7, 14, 30, 60, 90];
export const DEFAULT_COOLDOWN_DAYS = 14;
export const INTERESTS = [
  'cultura',
  'geografia',
  'attualità',
  'geopolitica',
  'storia',
  'tecnologia',
  'cucina',
  'musica',
];

export const LABELS = {
  theme: { dark: 'Scuro', light: 'Chiaro', system: 'Come il dispositivo' },
  accent: { lime: 'Lime', cyan: 'Ciano', violet: 'Viola', pink: 'Rosa' },
  textSize: { sm: 'Piccolo', md: 'Medio', lg: 'Grande', xl: 'Molto grande' },
  transcriptSize: { sm: 'Piccola', md: 'Media', lg: 'Grande' },
};

export const DEFAULTS = Object.freeze({
  appearance: { theme: 'dark', accent: 'lime', textSize: 'md', motion: true },
  reading: { pinyin: true, transcriptSize: 'md', rate: 1 },
  content: { types: [...CONTENT_TYPES], interests: [], cooldownDays: DEFAULT_COOLDOWN_DAYS },
});

const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const subset = (v, list, fallback) =>
  Array.isArray(v) ? list.filter((x) => v.includes(x)) : [...fallback];

/** Accetta qualsiasi cosa (JSON corrotto, versioni vecchie, valori fuori elenco) e restituisce impostazioni valide. */
export function normalizeSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const a = r.appearance ?? {};
  const l = r.reading ?? {};
  const c = r.content ?? {};
  const types = subset(c.types, CONTENT_TYPES, DEFAULTS.content.types);
  return {
    appearance: {
      theme: oneOf(a.theme, THEMES, DEFAULTS.appearance.theme),
      accent: oneOf(a.accent, ACCENTS, DEFAULTS.appearance.accent),
      textSize: oneOf(a.textSize, TEXT_SIZES, DEFAULTS.appearance.textSize),
      motion: typeof a.motion === 'boolean' ? a.motion : DEFAULTS.appearance.motion,
    },
    reading: {
      pinyin: typeof l.pinyin === 'boolean' ? l.pinyin : DEFAULTS.reading.pinyin,
      transcriptSize: oneOf(l.transcriptSize, TRANSCRIPT_SIZES, DEFAULTS.reading.transcriptSize),
      rate: oneOf(Number(l.rate), RATES, DEFAULTS.reading.rate),
    },
    content: {
      // Almeno una tipologia deve restare attiva: il feed non può diventare invisibile per errore.
      types: types.length ? types : [...DEFAULTS.content.types],
      interests: subset(c.interests, INTERESTS, DEFAULTS.content.interests),
      cooldownDays: oneOf(Number(c.cooldownDays), COOLDOWN_CHOICES, DEFAULT_COOLDOWN_DAYS),
    },
  };
}

/** Unisce una modifica parziale per sezione: update({appearance:{theme:'light'}}). */
export function mergeSettings(current, patch) {
  const next = {};
  for (const section of Object.keys(DEFAULTS)) {
    next[section] = { ...current[section], ...(patch?.[section] ?? {}) };
  }
  return normalizeSettings(next);
}

/** Impostazioni nel dispositivo; se lo storage non è disponibile restano in memoria. */
export function createSettings(storage) {
  let memory = null;
  let updatedAt = 0;
  const listeners = new Set();
  const read = () => {
    try {
      const v = storage?.getItem(SETTINGS_KEY);
      if (v) {
        const parsed = JSON.parse(v);
        updatedAt = Number(parsed?.updated_at) || updatedAt;
        return normalizeSettings(parsed?.settings ?? parsed);
      }
    } catch {
      /* JSON corrotto o storage negato: si usa la memoria */
    }
    return memory ?? normalizeSettings(null);
  };
  let current = read();
  const write = (next, now = Date.now()) => {
    current = next;
    memory = next;
    updatedAt = now;
    let persisted = true;
    try {
      storage?.setItem(SETTINGS_KEY, JSON.stringify({ settings: next, updated_at: now }));
    } catch {
      persisted = false;
    }
    listeners.forEach((fn) => fn(next, persisted));
    return persisted;
  };
  return {
    get: () => current,
    get updatedAt() {
      return updatedAt;
    },
    update(patch, now) {
      write(mergeSettings(current, patch), now);
      return current;
    },
    /** Sostituisce tutto (importazione, ripristino dal database). */
    replace(raw, now) {
      write(normalizeSettings(raw), now);
      return current;
    },
    reset: () => write(normalizeSettings(null)),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** Applica le impostazioni di aspetto al documento (attributi sull'elemento radice). */
export function applyAppearance(settings, root, win = globalThis) {
  const a = settings.appearance;
  let theme = a.theme;
  if (theme === 'system') {
    theme = win.matchMedia?.('(prefers-color-scheme: light)')?.matches ? 'light' : 'dark';
  }
  root.dataset.theme = theme;
  root.dataset.accent = a.accent;
  root.dataset.textSize = a.textSize;
  if (a.motion) delete root.dataset.motion;
  else root.dataset.motion = 'off';
  return { theme };
}
