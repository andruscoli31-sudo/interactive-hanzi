// Migrazione dalla prima versione di Interactive (localStorage «ih.*» o file di backup): contenuti, raccolte, parole, bozze, testi, fonti, stato.
// Le chiavi vecchie non si toccano: la versione 1 resta apribile e la migrazione si può ripetere senza doppioni.
import type { Parola } from '../core/annota.ts';
import { toMarks } from '../core/pinyin.ts';
import type { Arrivo } from '../ponte/contratto.ts';
import type {
  Contenuto,
  Fonte,
  Nota,
  Progresso,
  Raccolta,
  Salvato,
  Tipo,
  VoceRaccolta,
} from './tipi.ts';

type R = Record<string, unknown>;
export interface PianoV1 {
  salvati: Salvato[];
  raccolte: Raccolta[];
  vociRaccolte: VoceRaccolta[];
  progressi: Progresso[];
  testi: { id: string; grezzo: string; aggiornato: string }[];
  fonti: (Fonte & { aggiornato: string })[];
  arrivi: Arrivo[];
  note: Nota[];
  interessi: string[];
  tema: 'system' | 'light' | 'dark' | null;
  pinyin: boolean | null;
  scartati: string[];
}
const s = (x: unknown): string =>
  typeof x === 'string' ? x.trim() : typeof x === 'number' ? String(x) : '';
const o = (x: unknown): R => (x && typeof x === 'object' && !Array.isArray(x) ? (x as R) : {});
const l = (x: unknown): R[] =>
  Array.isArray(x)
    ? x.filter((y): y is R => !!y && typeof y === 'object')
    : Object.values(o(x)).filter((y): y is R => !!y && typeof y === 'object');
const data = (...x: unknown[]): string => {
  for (const v of x) {
    const t = typeof v === 'number' ? v : Date.parse(s(v));
    if (Number.isFinite(t) && t > 0) return new Date(t).toISOString();
  }
  return '2026-12-01T00:00:00.000Z';
};
const nudo = (t: string): Parola[] => (t ? [{ t, p: [] }] : []);
const TIPO: Record<string, Tipo> = {
  video: 'video',
  music: 'musica',
  news: 'notizie',
  text: 'blog',
  blog: 'blog',
  other: 'blog',
};

/** Accetta il file di backup o l'insieme delle chiavi `ih.*` già analizzate. */
export function leggiV1(x: unknown): PianoV1 {
  const radice = o(x);
  const d = radice.app === 'interactive-hanzi' ? o(radice.data) : radice;
  const lib = o(d.library);
  const p: PianoV1 = {
    salvati: [],
    raccolte: [],
    vociRaccolte: [],
    progressi: [],
    testi: [],
    fonti: [],
    arrivi: [],
    note: [],
    interessi: [],
    tema: null,
    pinyin: null,
    scartati: [],
  };
  const vivi = (y: R) => !y.deleted_at && !y.deletedAt;
  const contenuti = new Map<string, Contenuto>();
  const perChiave = new Map<string, Contenuto>();
  for (const c of l(lib.contents).filter(vivi)) {
    const id = s(c.id);
    const url = s(c.url) || (/^https?:/.test(s(c.source_key)) ? s(c.source_key) : '');
    const yt =
      /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(url)?.[1] ??
      /^yt-([\w-]{11})$/.exec(s(c.source_key))?.[1] ??
      '';
    const titolo = s(c.title);
    if (!id || (!titolo && !url)) {
      p.scartati.push(`contenuto ${id || 'senza id'}`);
      continue;
    }
    const meta = o(c.metadata);
    const n: Contenuto = {
      id: yt ? `v-${yt}` : `v1-${id}`,
      tipo: TIPO[s(c.type)] ?? 'blog',
      tema: '',
      titolo: nudo(titolo || url),
      estratto: nudo(s(meta.excerpt) || s(meta.summary)),
      editore: s(meta.source) || s(meta.channel) || dominio(url),
      fonteId: 'v1',
      url: /^https?:/.test(url) ? url : null,
      video: yt || null,
      audio: s(meta.audio) || null,
      durata: null,
      img: yt
        ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`
        : s(meta.image) || s(meta.thumbnail) || null,
      quando: data(c.published_at, c.created_at),
      livello: 0,
      studenti: false,
    };
    contenuti.set(id, n);
    perChiave.set(s(c.source_key), n);
    if (url) perChiave.set(url, n);
    if (yt) perChiave.set(`yt:${yt}`, n);
    if (s(c.source_key) !== 'demo')
      p.salvati.push({ id: n.id, contenuto: n, aggiornato: data(c.updated_at, c.created_at) });
  }
  for (const c of l(lib.collections).filter(vivi)) {
    const id = s(c.id);
    if (!id || !s(c.name)) continue;
    p.raccolte.push({
      id: `v1-${id}`,
      nome: s(c.name),
      padre: s(c.parent_id) ? `v1-${s(c.parent_id)}` : null,
      colore: 'giada',
      tag: [],
      ordine: Number(c.position) || 0,
      aggiornato: data(c.updated_at, c.created_at),
    });
  }
  const raccolte = new Set(p.raccolte.map((r) => r.id));
  for (const v of l(lib.collection_contents).filter(vivi)) {
    const r = `v1-${s(v.collection_id)}`;
    const c = contenuti.get(s(v.content_id));
    if (!raccolte.has(r) || !c) continue;
    p.vociRaccolte.push({
      id: `${r}:${c.id}`,
      raccolta: r,
      contenuto: c.id,
      ordine: Number(v.position) || 0,
      aggiornato: data(v.updated_at, v.created_at),
    });
  }

  // Parole, frasi e bozze, ciascuna con i suoi contesti, diventano arrivi per Hanzi Studio.
  const parole = new Map(
    l(lib.lexical_items)
      .filter(vivi)
      .map((w) => [s(w.id), w]),
  );
  const occorrenze = l(lib.occurrences).filter(vivi);
  const arrivo = (
    id: string,
    w: R | undefined,
    frase: string,
    fraseIt: string,
    y: R,
    quando: string,
  ) => {
    const zh = w ? s(w.characters) : frase;
    if (!/[㐀-鿿]/.test(zh)) return;
    const c = contenuti.get(s(y.content_id));
    const h = o(o(w?.extra).hanzi);
    const f = o(o(y.extra).fields);
    p.arrivi.push({
      id: `v1:${id}`,
      v: 1,
      tipo: w ? 'parola' : 'frase',
      zh,
      pinyin: w ? spazia(s(w.pinyin_key), s(w.pinyin)) : '',
      glossaEn: s(w?.meaning) || s(h.enProv),
      significatoIt: s(h.it) || s(f.it),
      frase: frase || s(h.ex) || s(f.ex),
      frasePinyin: '',
      fraseIt,
      fonte: {
        contenutoId: c?.id ?? '',
        titolo: c?.titolo.map((q) => q.t).join('') ?? '',
        editore: c?.editore ?? '',
        url: c?.url ?? null,
        tipo: c?.tipo ?? '',
        ms: typeof y.timestamp_ms === 'number' ? y.timestamp_ms : null,
        riga: null,
      },
      creatoIl: quando,
      dispositivo: 'versione-1',
    });
  };
  const salvate = new Set<string>();
  for (const v of l(lib.saves).filter(vivi)) {
    if (s(v.kind) === 'word') salvate.add(s(v.lexical_item_id));
    else arrivo(`s:${s(v.id)}`, undefined, s(v.sentence), s(v.translation), v, data(v.created_at));
  }
  const conContesto = new Set<string>();
  for (const y of occorrenze) {
    const w = parole.get(s(y.lexical_item_id));
    if (!w) continue;
    conContesto.add(s(w.id));
    arrivo(`o:${s(y.id)}`, w, s(y.sentence), s(y.context), y, data(y.created_at));
  }
  for (const b of l(lib.drafts).filter(vivi)) {
    const w = parole.get(s(b.lexical_item_id));
    if (s(b.kind) === 'note') {
      p.note.push({
        id: `v1-${s(b.id)}`,
        giorno: data(b.created_at).slice(0, 10),
        testo: s(b.text),
        contenuto: contenuti.get(s(b.content_id))?.id ?? null,
        aggiornato: data(b.updated_at, b.created_at),
      });
    } else if (w ? !conContesto.has(s(w.id)) : true) {
      arrivo(
        `b:${s(b.id)}`,
        w,
        w ? s(o(o(b.extra).fields).ex) : s(b.text),
        '',
        b,
        data(b.created_at),
      );
      if (w) conContesto.add(s(w.id));
    }
  }
  for (const id of salvate)
    if (!conContesto.has(id) && parole.has(id))
      arrivo(`p:${id}`, parole.get(id), '', '', {}, data(parole.get(id)!.created_at));

  for (const [k, y] of Object.entries(o(d.lyrics))) {
    const g = s(o(y).text);
    const yt = /(?:v=|^yt-)([\w-]{11})/.exec(k)?.[1];
    const id = perChiave.get(k)?.id ?? (yt ? `v-${yt}` : null);
    if (g && id) p.testi.push({ id, grezzo: g, aggiornato: data(o(y).at) });
    else if (g) p.scartati.push(`testo di ${k}`);
  }
  for (const f of l(o(d.feed).sources).filter(vivi)) {
    const url = s(f.url);
    if (!/^https?:/.test(url)) continue;
    p.fonti.push({
      id: `mia-${s(f.id)}`,
      nome: s(f.title) || url,
      tipo: TIPO[s(f.category)] ?? 'blog',
      tema: '',
      feed: url,
      sito: url,
      editore: s(f.title) || dominio(url),
      mia: true,
      aggiornato: data(f.updated_at, f.created_at),
    });
  }
  for (const [k, y] of Object.entries(o(o(d.opened).entries))) {
    const c = perChiave.get(k) ?? perChiave.get(k.replace(/^[uk]:/, ''));
    const quando = data(o(y).last_opened_at);
    if (c)
      p.progressi.push({
        id: c.id,
        ms: 0,
        riga: 0,
        minuti: 0,
        volte: Number(o(y).count) || 1,
        finito: false,
        aperto: quando,
        aggiornato: quando,
      });
  }
  const imp = o(d.settings);
  const tema = s(o(imp.appearance).theme);
  if (tema === 'dark' || tema === 'light' || tema === 'system') p.tema = tema;
  const I = o(imp.content).interests;
  const MAPPA: Record<string, string> = {
    attualità: 'notizie',
    geopolitica: 'notizie',
    geografia: 'viaggi',
  };
  if (Array.isArray(I))
    p.interessi = [
      ...new Set(
        I.map(s)
          .filter(Boolean)
          .map((x) => MAPPA[x] ?? x),
      ),
    ];
  if (d.pinyin === 'on' || d.pinyin === 'off') p.pinyin = d.pinyin === 'on';
  return p;
}
const dominio = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
/** «jiao3zi5» + «jiǎozi» → «jiǎo zi». */
const spazia = (chiave: string, unito: string): string => {
  const m = chiave.match(/[a-z:]+[1-5]/g);
  return m ? m.map(toMarks).join(' ') : unito;
};
export const quantiV1 = (p: PianoV1): number =>
  p.salvati.length +
  p.raccolte.length +
  p.arrivi.length +
  p.testi.length +
  p.fonti.length +
  p.note.length;

/** Raccoglie le chiavi `ih.*` presenti nel browser. */
export function daLocalStorage(st: Pick<Storage, 'getItem'>): R | null {
  const out: R = {};
  for (const k of ['library', 'settings', 'pinyin', 'feed', 'opened', 'lyrics']) {
    const t = st.getItem(`ih.${k}`);
    if (!t) continue;
    try {
      out[k] = JSON.parse(t);
    } catch {
      out[k] = t;
    }
  }
  return Object.keys(out).length ? out : null;
}
