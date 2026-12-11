// Testi di canzone incollati dall'utente: restano sul dispositivo (non entrano nello schema condiviso con Hanzi SRS).
export const LYRICS_KEY = 'ih.lyrics';
export const LYRICS_MAX_CHARS = 20000;
const MAX_ENTRIES = 50;

const read = (storage) => {
  try {
    const o = JSON.parse(storage?.getItem(LYRICS_KEY) ?? 'null');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
};

export function loadLyrics(storage, key) {
  return read(storage)[key]?.text ?? null;
}

/** Salva (o, con testo vuoto, toglie) il testo di un contenuto. Restituisce true se salvato. */
export function saveLyrics(storage, key, text, now = Date.now()) {
  const all = read(storage);
  const clean = String(text ?? '')
    .trim()
    .slice(0, LYRICS_MAX_CHARS);
  if (clean) all[key] = { text: clean, at: now };
  else delete all[key];
  const kept = Object.keys(all)
    .sort((a, b) => all[b].at - all[a].at)
    .slice(0, MAX_ENTRIES);
  try {
    storage?.setItem(LYRICS_KEY, JSON.stringify(Object.fromEntries(kept.map((k) => [k, all[k]]))));
    return true;
  } catch {
    return false;
  }
}
