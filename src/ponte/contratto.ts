// Contratto dati tra Hanzi Studio e Interactive Hanzi, versione 1. File IDENTICO nei due repository (docs/ponte.md).
// Regola: Interactive scrive solo arrivi (in sola aggiunta), giornate e vetrina; Studio scrive ricevute e stati.
// Interactive non modifica mai lemmi o stati di ripasso. Guardare o ascoltare non è un ripasso.

export const VERSIONE_PONTE = 1;
export const PERCORSO_STUDIO = '/hanzi-studio/';
export const PERCORSO_INTERACTIVE = '/interactive-hanzi/';

export interface FonteArrivo {
  contenutoId: string;
  titolo: string;
  editore: string;
  url: string | null;
  tipo: string;
  /** Momento nel video o nell'audio, in millisecondi. */
  ms: number | null;
  /** Numero della riga del testo o della trascrizione. */
  riga: number | null;
}

/** Una parola o una frase incontrata in Interactive e mandata a Studio. Non cambia mai dopo la creazione. */
export interface Arrivo {
  id: string;
  v: 1;
  tipo: 'parola' | 'frase';
  zh: string;
  /** Pinyin con i segni di tono, sillabe separate da spazi. */
  pinyin: string;
  /** Significato provvisorio in inglese (CC-CEDICT): non è mai la traduzione italiana. */
  glossaEn: string;
  /** Significato italiano, solo se scritto o confermato dall'utente. */
  significatoIt: string;
  frase: string;
  frasePinyin: string;
  fraseIt: string;
  fonte: FonteArrivo;
  creatoIl: string;
  dispositivo: string;
}

export type EsitoArrivo = 'accettato' | 'contesto' | 'scartato' | 'ripristinato';

/** Che cosa ha deciso Studio di un arrivo. Anche le ricevute si aggiungono soltanto: vale l'ultima. */
export interface Ricevuta {
  id: string;
  v: 1;
  arrivoId: string;
  esito: EsitoArrivo;
  lemmaId: string | null;
  il: string;
  dispositivo: string;
}

export type StatoStudio = 'consolidata' | 'studio' | 'bozza';

/** Fotografia di un lemma di Studio, per colorare i testi e scegliere i consigli. */
export interface StatoLemma {
  zh: string;
  lemmaId: string;
  stato: StatoStudio;
  pinyin: string;
  significato: string;
  hsk: number | null;
  /** Prossimo ripasso (ISO) o null. */
  scadenza: string | null;
  /** Sbagliata di recente o fragile. */
  debole: boolean;
}

/** Attività di un giorno, una riga per app e dispositivo: si sommano. */
export interface Giornata {
  id: string;
  app: 'studio' | 'interactive';
  giorno: string;
  dispositivo: string;
  minuti: number;
  /** Contenuti aperti (Interactive) o ripassi (Studio). */
  attivita: number;
  /** Parole mandate a Studio (Interactive) o parole nuove iniziate (Studio). */
  parole: number;
  aggiornato: string;
}

/** Contenuti che Interactive propone nella Home di Studio. */
export interface Vetrina {
  id: 'oggi';
  il: string;
  voci: {
    id: string;
    titolo: string;
    /** Facoltativo: i testi scritti da una versione precedente non l'hanno. */
    pinyin?: string;
    editore: string;
    tipo: string;
    img: string | null;
    percento: number;
    parole: string[];
  }[];
}

const testo = (x: unknown, max: number): string =>
  typeof x === 'string' ? x.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const CINESE = /[㐀-鿿豈-﫿]/;

/** Controlla e ripulisce un arrivo ricevuto (anche da un altro dispositivo). null = da ignorare. */
export function leggiArrivo(x: unknown): Arrivo | null {
  if (!x || typeof x !== 'object') return null;
  const a = x as Partial<Arrivo>;
  const zh = testo(a.zh, 200);
  if (a.v !== 1 || !testo(a.id, 120) || !CINESE.test(zh)) return null;
  if (a.tipo !== 'parola' && a.tipo !== 'frase') return null;
  if (!a.creatoIl || Number.isNaN(Date.parse(a.creatoIl))) return null;
  const f = (a.fonte ?? {}) as Partial<FonteArrivo>;
  const url = testo(f.url, 600);
  const num = (n: unknown) =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
  return {
    id: testo(a.id, 120),
    v: 1,
    tipo: a.tipo,
    zh,
    pinyin: testo(a.pinyin, 400),
    glossaEn: testo(a.glossaEn, 400),
    significatoIt: testo(a.significatoIt, 400),
    frase: testo(a.frase, 500),
    frasePinyin: testo(a.frasePinyin, 1200),
    fraseIt: testo(a.fraseIt, 800),
    fonte: {
      contenutoId: testo(f.contenutoId, 200),
      titolo: testo(f.titolo, 200),
      editore: testo(f.editore, 120),
      url: /^https?:\/\//.test(url) ? url : null,
      tipo: testo(f.tipo, 30),
      ms: num(f.ms),
      riga: num(f.riga),
    },
    creatoIl: a.creatoIl,
    dispositivo: testo(a.dispositivo, 80),
  };
}

/** Ultima ricevuta per ogni arrivo. */
export function ultimeRicevute(ricevute: readonly Ricevuta[]): Map<string, Ricevuta> {
  const m = new Map<string, Ricevuta>();
  for (const r of ricevute) {
    const p = m.get(r.arrivoId);
    if (!p || r.il > p.il || (r.il === p.il && r.id > p.id)) m.set(r.arrivoId, r);
  }
  return m;
}

/** Arrivi ancora da decidere: senza ricevuta o ripristinati, dal più recente. */
export function daDecidere(arrivi: readonly Arrivo[], ricevute: readonly Ricevuta[]): Arrivo[] {
  const m = ultimeRicevute(ricevute);
  return arrivi
    .filter((a) => {
      const r = m.get(a.id);
      return !r || r.esito === 'ripristinato';
    })
    .sort((a, b) => b.creatoIl.localeCompare(a.creatoIl));
}

export interface GruppoArrivi {
  chiave: string;
  tipo: Arrivo['tipo'];
  zh: string;
  arrivi: Arrivo[];
}
const senzaSpazi = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s'’]/g, '');

/** Stessa parola con la stessa lettura incontrata più volte = un solo gruppo con più contesti. */
export function raggruppa(arrivi: readonly Arrivo[]): GruppoArrivi[] {
  const g = new Map<string, GruppoArrivi>();
  for (const a of arrivi) {
    const chiave = `${a.tipo}:${a.zh}:${a.tipo === 'parola' ? senzaSpazi(a.pinyin) : ''}`;
    const x = g.get(chiave);
    if (x) x.arrivi.push(a);
    else g.set(chiave, { chiave, tipo: a.tipo, zh: a.zh, arrivi: [a] });
  }
  return [...g.values()];
}

export type StatoInvio = 'in arrivo' | 'accettata' | 'scartata';
export function statoInvio(arrivoId: string, m: ReadonlyMap<string, Ricevuta>): StatoInvio {
  const e = m.get(arrivoId)?.esito;
  return e === 'accettato' || e === 'contesto'
    ? 'accettata'
    : e === 'scartato'
      ? 'scartata'
      : 'in arrivo';
}

// ---------- indirizzi tra le due app ----------

/** Base dell'altra app: stessa origine, sia su GitHub Pages sia nell'APK. */
const con = (
  base: string,
  percorso: string,
  q: Record<string, string | number | null | undefined>,
): string => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q))
    if (v !== null && v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return `${base}${percorso}${s ? `?${s}` : ''}`;
};
/** Apre una parola nel mondo reale: dove l'ho incontrata e nuovi contenuti. */
export const linkParola = (zh: string, da?: string): string =>
  con(PERCORSO_INTERACTIVE, `parola/${encodeURIComponent(zh)}`, { da });
/** Apre un contenuto al punto esatto. */
export const linkContenuto = (
  id: string,
  punto: { ms?: number | null; riga?: number | null } = {},
  da?: string,
): string =>
  con(PERCORSO_INTERACTIVE, `leggi/${encodeURIComponent(id)}`, {
    ms: punto.ms,
    riga: punto.riga,
    da,
  });
export const linkLemma = (lemmaId: string, da?: string): string =>
  con(PERCORSO_STUDIO, `archivio/lemma/${encodeURIComponent(lemmaId)}`, { da });
export const linkInArrivo = (da?: string): string =>
  con(PERCORSO_STUDIO, 'bozze', { vista: 'arrivi', da });
export const linkGrammatica = (id: string, da?: string): string =>
  con(PERCORSO_STUDIO, `archivio/grammatica/${encodeURIComponent(id)}`, { da });

/** Indirizzo di ritorno accettabile: solo un percorso interno di una delle due app. */
export function ritornoValido(da: string | null | undefined): string | null {
  if (!da || da.length > 800 || /[\\\s]/.test(da)) return null;
  try {
    const u = new URL(da, 'https://x.invalid');
    if (u.origin !== 'https://x.invalid') return null;
    const p = u.pathname;
    return p.startsWith(PERCORSO_STUDIO) || p.startsWith(PERCORSO_INTERACTIVE)
      ? `${p}${u.search}${u.hash}`
      : null;
  } catch {
    return null;
  }
}
