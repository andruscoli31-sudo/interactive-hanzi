// «Dettagli da affinare»: attività a carico dell'utente, salvate SOLO sul dispositivo (come config-store.js):
// non entrano nel database condiviso, non si sincronizzano con Hanzi e non finiscono nel backup. Nessun contatore né notifica.
// Voce: { id, title, created: 'AAAA-MM-GG', steps: [{ text, cmd? }], order }. Test: tests/todos.test.js.
export const TODOS_KEY = 'ih.todos';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** «2026-12-11» → «11/12/2026» (senza fusi orari: è una data di calendario). */
export function formatDay(day) {
  const m = DAY.exec(String(day ?? ''));
  return m ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '';
}

const clean = (raw) => {
  const state = { items: [], seeded: [] };
  if (Array.isArray(raw?.items)) {
    for (const it of raw.items) {
      if (it && typeof it.id === 'string' && typeof it.title === 'string') {
        state.items.push({
          id: it.id,
          title: it.title,
          created: DAY.test(it.created) ? it.created : '',
          steps: Array.isArray(it.steps)
            ? it.steps
                .filter((s) => s && typeof s.text === 'string')
                .map((s) => ({ text: s.text, ...(s.cmd ? { cmd: String(s.cmd) } : {}) }))
            : [],
          order: Number.isFinite(it.order) ? it.order : state.items.length,
        });
      }
    }
  }
  if (Array.isArray(raw?.seeded)) state.seeded = raw.seeded.filter((x) => typeof x === 'string');
  return state;
};

/**
 * @param storage localStorage o simile
 * @param seeds   voci iniziali [{ key, title, created, steps }]: ognuna si aggiunge una sola volta (anche dopo che l'utente la elimina)
 */
export function createTodoStore(storage, seeds = []) {
  let state;
  try {
    state = clean(JSON.parse(storage?.getItem(TODOS_KEY) ?? 'null'));
  } catch {
    state = clean(null);
  }
  const open = new Set(); // dettagli aperti: solo a schermo, non si salva
  const save = () => {
    try {
      storage?.setItem(TODOS_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false; // archiviazione piena: la voce resta in memoria per questa sessione
    }
  };
  const newId = () =>
    globalThis.crypto?.randomUUID?.() ??
    `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  let seededNow = false;
  for (const seed of seeds) {
    if (state.seeded.includes(seed.key)) continue;
    state.items.push({
      id: `seed-${seed.key}`,
      title: seed.title,
      created: seed.created,
      steps: seed.steps ?? [],
      order: state.items.length,
    });
    state.seeded.push(seed.key);
    seededNow = true;
  }
  if (seededNow) save();

  return {
    /** Dalla più recente in alto; a pari data, nell'ordine di inserimento. */
    list: () =>
      [...state.items].sort((a, b) =>
        a.created === b.created ? a.order - b.order : a.created < b.created ? 1 : -1,
      ),
    add({ title, steps = [], created }) {
      const t = String(title ?? '').trim();
      if (!t) throw new Error('Scrivi un titolo');
      const day = DAY.test(created) ? created : new Date().toISOString().slice(0, 10);
      const item = {
        id: newId(),
        title: t.slice(0, 120),
        created: day,
        steps: steps.map((s) => ({
          text: String(s.text ?? ''),
          ...(s.cmd ? { cmd: String(s.cmd) } : {}),
        })),
        order: state.items.length,
      };
      state.items.push(item);
      save();
      return item;
    },
    remove(id) {
      const n = state.items.length;
      state.items = state.items.filter((i) => i.id !== id);
      open.delete(id);
      if (state.items.length === n) return false;
      save();
      return true;
    },
    isOpen: (id) => open.has(id),
    toggle(id) {
      if (open.has(id)) open.delete(id);
      else if (state.items.some((i) => i.id === id)) open.add(id);
      return open.has(id);
    },
  };
}
