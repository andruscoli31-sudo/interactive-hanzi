// Dizionario CC-CEDICT locale: indice per parola e per pinyin senza toni. Logica pura.
import { plain, toMarks, toMarksList } from './pinyin.ts';

export interface Voce {
  word: string;
  syllables: string[];
  key: string;
  defs: string[];
}
export interface Dizionario {
  size: number;
  maxLen: number;
  has(w: string): boolean;
  get(w: string): Voce[];
  search(q: string, limit?: number): Voce[];
}

/** «surname Huo» non è il significato che si cerca: va in fondo. */
const COGNOME = /^(surname |old variant|variant of)/;
export function parseDizionario(tsv: string): Dizionario {
  // Righe grezze: si analizzano solo le voci chieste, così il caricamento resta veloce sul telefono.
  const raw = new Map<string, string | string[]>();
  let maxLen = 1;
  let size = 0;
  for (const line of tsv.split('\n')) {
    const t = line.indexOf('\t');
    if (t < 1) continue;
    const w = line.slice(0, t);
    size++;
    if (w.length > maxLen) maxLen = w.length;
    const prev = raw.get(w);
    if (prev === undefined) raw.set(w, line);
    else if (typeof prev === 'string') raw.set(w, [prev, line]);
    else prev.push(line);
  }
  const parse = (line: string): Voce => {
    const [word, pin, ...defs] = line.split('\t');
    const syllables = pin.split(' ');
    return {
      word,
      syllables,
      key: syllables.join('').toLowerCase(),
      defs: defs.map(leggibile).sort((a, b) => Number(COGNOME.test(a)) - Number(COGNOME.test(b))),
    };
  };
  const get = (w: string): Voce[] => {
    const r = raw.get(w);
    return r === undefined ? [] : (typeof r === 'string' ? [r] : r).map(parse);
  };
  return {
    size,
    maxLen: Math.min(maxLen, 12),
    has: (w) => raw.has(w),
    get,
    search(q, limit = 40) {
      const query = q.trim();
      if (!query) return [];
      const out: { v: string; s: number }[] = [];
      const zh = /[㐀-鿿]/.test(query);
      const p = zh ? '' : plain(query);
      const low = ` ${query.toLowerCase()}`;
      for (const [w, r] of raw) {
        for (const line of typeof r === 'string' ? [r] : r) {
          let s = 0;
          if (zh) {
            if (w === query) s = 100;
            else if (w.startsWith(query)) s = 60 - w.length;
            else if (w.includes(query)) s = 40 - w.length;
          } else {
            const parts = line.split('\t');
            const py = parts[1]
              .replace(/[\s\d]/g, '')
              .replace(/u:/g, 'u')
              .toLowerCase();
            if (p && py === p) s = 90 - w.length;
            else if (` ${parts.slice(2).join(' / ').toLowerCase()} `.includes(`${low} `))
              s = 50 - w.length;
            else if (p.length > 2 && py.startsWith(p)) s = 30 - w.length;
          }
          if (s > 0) out.push({ v: line, s });
        }
      }
      return out
        .sort((a, b) => b.s - a.s)
        .slice(0, limit)
        .map((o) => parse(o.v));
    },
  };
}

const REF = /([㐀-鿿豈-﫿|]+)\[([A-Za-z0-9: ]+)\]/g;
/** «CL:家[jia1],個|个[ge4]» → «classificatore: 家 (jiā), 个 (gè)». */
export function leggibile(def: string): string {
  const s = def.replace(REF, (_, h: string, p: string) => {
    const zh = h.includes('|') ? h.split('|')[1] : h;
    return `${zh} (${toMarksList(p).join(' ')})`;
  });
  return s.startsWith('CL:') ? `classificatore: ${s.slice(3).replace(/,/g, ', ')}` : s;
}
export const sillabe = (v: Voce): string[] => v.syllables.map(toMarks);
