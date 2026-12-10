// Ponte da Hanzi SRS: «Approfondisci» apre questa app con ?q=<parola> e scrive la chiave `hanzi-bridge`
// ({v:1, focus, ts}) nello stesso localStorage (stessa origine su GitHub Pages). All'avvio la parola va in
// primo piano nell'area Approfondimento. Nessun dato personale: solo la parola cercata.
import { readingsFor } from './lexicon/readings.js';

export const BRIDGE_KEY = 'hanzi-bridge';
export const BRIDGE_TTL_MS = 10 * 60 * 1000; // una chiave più vecchia non riguarda questa apertura

const isWord = (w) => typeof w === 'string' && /^\p{Script=Han}{1,12}$/u.test(w);

/** Parola da mettere in primo piano: prima ?q=, poi la chiave recente; '' se non c'è o non è cinese. */
export function bridgeFocus({ search = '', storage, now = Date.now() } = {}) {
  const q = new URLSearchParams(search).get('q')?.trim();
  if (isWord(q)) return q;
  try {
    const o = JSON.parse(storage?.getItem(BRIDGE_KEY) ?? 'null');
    if (o?.v === 1 && isWord(o.focus) && now - o.ts >= 0 && now - o.ts < BRIDGE_TTL_MS) {
      return o.focus;
    }
  } catch {
    // chiave illeggibile: come se non ci fosse
  }
  return '';
}

/** La chiave serve una volta sola: dopo l'avvio si toglie, così una riapertura non ripropone la parola. */
export function consumeBridge(storage) {
  try {
    storage?.removeItem(BRIDGE_KEY);
  } catch {
    // archiviazione non disponibile: niente da togliere
  }
}

/** Dati della scheda: pinyin e significati (al massimo 3 per lettura) dal dizionario, se caricato. */
export function bridgeEntry(dict, word) {
  const readings = readingsFor(dict, word, []).filter((r) => r.inDict);
  return {
    word,
    readings: readings.map((r) => ({ pinyin: r.pinyin, defs: r.defs.slice(0, 3) })),
  };
}

/** Mostra la parola nella zona vuota dell'Approfondimento. Solo textContent: la parola arriva dall'indirizzo. */
export function renderBridge(doc, host, entry) {
  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const box = el('div', 'empty-state bridge');
  box.dataset.bridge = entry.word;
  box.append(el('h3', null, 'Da Hanzi SRS'));
  const zh = el('p', 'hanzi', entry.word);
  zh.lang = 'zh-Hans';
  box.append(zh);
  if (!entry.readings.length) {
    box.append(el('p', null, 'Parola non trovata nel dizionario.'));
  }
  for (const r of entry.readings) {
    box.append(el('p', 'pinyin', r.pinyin));
    const list = el('ul', 'bridge-defs');
    for (const d of r.defs) list.append(el('li', null, d));
    box.append(list);
  }
  host.replaceChildren(box);
}
