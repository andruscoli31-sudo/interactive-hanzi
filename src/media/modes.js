// Modalità di lettura e preferenze del lettore. Logica pura (testata in tests/modes.test.js).

export const MODES = ['immersione', 'supporto', 'completa', 'personalizzata'];
export const MODE_LABELS = {
  immersione: 'Immersione',
  supporto: 'Supporto',
  completa: 'Completa',
  personalizzata: 'Personalizzata',
};
export const MODE_HINTS = {
  immersione: 'Solo cinese',
  supporto: 'Cinese e pinyin',
  completa: 'Cinese, pinyin e traduzione',
  personalizzata: 'Scegli i livelli',
};

export const LAYERS = ['zh', 'py', 'tr'];
export const LAYER_LABELS = { zh: 'Cinese', py: 'Pinyin', tr: 'Traduzione' };

/** Dove compare il pinyin: sopra i caratteri, oppure solo quando si interagisce con la parola. */
export const PLACEMENTS = ['sopra', 'tocco'];
export const PLACEMENT_LABELS = { sopra: 'Sopra i caratteri', tocco: 'Solo al tocco' };

export const SIZES = ['sm', 'md', 'lg'];
export const SIZE_LABELS = { sm: 'Piccolo', md: 'Medio', lg: 'Grande' };

export const READER_KEY = 'ih.reader';

export const DEFAULT_PREFS = Object.freeze({
  mode: 'completa', // studente A1–A2: tutto il supporto, da ridurre man mano
  custom: Object.freeze({ zh: true, py: true, tr: false }),
  placement: 'sopra',
  size: 'md',
});

/** Livelli visibili per una modalità. In 'personalizzata' decide l'utente. */
export function layersFor(mode, custom = DEFAULT_PREFS.custom) {
  switch (mode) {
    case 'immersione':
      return { zh: true, py: false, tr: false };
    case 'supporto':
      return { zh: true, py: true, tr: false };
    case 'completa':
      return { zh: true, py: true, tr: true };
    default:
      return { zh: Boolean(custom.zh), py: Boolean(custom.py), tr: Boolean(custom.tr) };
  }
}

/** Cambia un livello della modalità personalizzata, ma ne lascia sempre almeno uno attivo. */
export function setCustomLayer(custom, layer, value) {
  const next = { ...custom, [layer]: Boolean(value) };
  return LAYERS.some((l) => next[l]) ? next : { ...custom };
}

/** Accetta qualsiasi cosa (JSON corrotto, versioni vecchie) e restituisce preferenze valide. */
export function normalizePrefs(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const custom = { ...DEFAULT_PREFS.custom };
  if (r.custom && typeof r.custom === 'object') {
    for (const l of LAYERS) if (typeof r.custom[l] === 'boolean') custom[l] = r.custom[l];
  }
  if (!LAYERS.some((l) => custom[l])) Object.assign(custom, DEFAULT_PREFS.custom);
  return {
    mode: MODES.includes(r.mode) ? r.mode : DEFAULT_PREFS.mode,
    custom,
    placement: PLACEMENTS.includes(r.placement) ? r.placement : DEFAULT_PREFS.placement,
    size: SIZES.includes(r.size) ? r.size : DEFAULT_PREFS.size,
  };
}

/** Preferenze nel dispositivo; se lo storage non è disponibile restano in memoria. */
export function createReaderPrefs(storage) {
  let memory = null;
  const read = () => {
    try {
      const v = storage?.getItem(READER_KEY);
      if (v) return normalizePrefs(JSON.parse(v));
    } catch {
      /* JSON corrotto o storage negato: si usa la memoria */
    }
    return memory ?? normalizePrefs(null);
  };
  return {
    get: read,
    update(patch) {
      const next = normalizePrefs({ ...read(), ...patch });
      memory = next;
      try {
        storage?.setItem(READER_KEY, JSON.stringify(next));
      } catch {
        /* resta in memoria */
      }
      return next;
    },
  };
}
