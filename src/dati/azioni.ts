// Azioni dell'utente sui dati locali: salvare, raccolte, testi, progressi, diario, invio a Studio, importazione della versione 1.
import type { Parola } from '../core/annota';
import { frasi, leggiTrascrizione } from '../core/sottotitoli';
import type { RigaGrezza } from '../core/sottotitoli';
import { annota, vociDi } from '../app/lessico';
import type { Arrivo } from '../ponte/contratto';
import { giornoLocale, nuovoId } from '../ponte/deposito';
import { completa } from './catalogo';
import { daLocalStorage, leggiV1, quantiV1 } from './migrazioneV1';
import type { PianoV1 } from './migrazioneV1';
import { cambia, cambiaComuni, db, impostazioni, ponte } from './stato';
import type { Contenuto, Raccolta, Riga, Testo } from './tipi';

const ora = () => new Date().toISOString();
export const nudo = (p: readonly Parola[]): string => p.map((x) => x.t).join('');
export const pinyinDi = (p: readonly Parola[]): string =>
  p.flatMap((x) => (x.p.length ? [x.p.join('')] : [])).join(' ');

export async function salva(c: Contenuto): Promise<void> {
  await db.salvati.put({
    id: c.id,
    contenuto: await completa(c).catch(() => c),
    aggiornato: ora(),
  });
}
export async function togliSalvato(id: string): Promise<void> {
  await db.transaction('rw', db.salvati, db.vociRaccolte, async () => {
    await db.salvati.delete(id);
    await db.vociRaccolte.where('contenuto').equals(id).delete();
  });
}
export async function creaRaccolta(
  nome: string,
  padre: string | null = null,
  colore = 'giada',
): Promise<Raccolta> {
  const n = nome.trim().slice(0, 60);
  if (!n) throw new Error('Scrivi un nome per la raccolta.');
  const r: Raccolta = {
    id: nuovoId(),
    nome: n,
    padre,
    colore,
    tag: [],
    ordine: await db.raccolte.count(),
    aggiornato: ora(),
  };
  await db.raccolte.add(r);
  return r;
}
export const cambiaRaccolta = (id: string, p: Partial<Raccolta>) =>
  db.raccolte.update(id, { ...p, aggiornato: ora() });
/** Elimina la raccolta: i contenuti restano nei Salvati, le sottoraccolte salgono di un livello. */
export async function eliminaRaccolta(id: string): Promise<void> {
  await db.transaction('rw', db.raccolte, db.vociRaccolte, async () => {
    const r = await db.raccolte.get(id);
    await db.raccolte
      .filter((x) => x.padre === id)
      .modify({ padre: r?.padre ?? null, aggiornato: ora() });
    await db.vociRaccolte.where('raccolta').equals(id).delete();
    await db.raccolte.delete(id);
  });
}
export async function mettiInRaccolta(
  c: Contenuto,
  raccolta: string,
  dentro: boolean,
): Promise<void> {
  const id = `${raccolta}:${c.id}`;
  if (!dentro) {
    await db.vociRaccolte.delete(id);
    return;
  }
  if (!(await db.salvati.get(c.id))) await salva(c);
  const n = await db.vociRaccolte.where('raccolta').equals(raccolta).count();
  await db.vociRaccolte.put({ id, raccolta, contenuto: c.id, ordine: n, aggiornato: ora() });
}
export async function scambia(
  tavola: 'raccolte' | 'vociRaccolte',
  a: { id: string; ordine: number },
  b: { id: string; ordine: number },
): Promise<void> {
  const t = db[tavola] as typeof db.raccolte;
  const pari = a.ordine === b.ordine;
  await db.transaction('rw', t, async () => {
    await t.update(a.id, { ordine: b.ordine, aggiornato: ora() });
    await t.update(b.id, { ordine: pari ? a.ordine + 1 : a.ordine, aggiornato: ora() });
  });
}

// ---------- testi ----------
export async function righeDa(grezze: readonly RigaGrezza[]): Promise<Riga[]> {
  const testi = await annota(grezze.map((g) => g.testo));
  return grezze.map((g, i) => ({
    t: testi[i],
    ...(g.da !== undefined ? { da: g.da, a: g.a } : {}),
    ...(g.it ? { it: g.it } : {}),
  }));
}
export async function salvaTesto(
  id: string,
  grezzo: string,
  origine: Testo['origine'],
  semplice = false,
): Promise<Testo> {
  const g = semplice ? frasi(grezzo).map((testo) => ({ testo })) : leggiTrascrizione(grezzo);
  if (!g.length) throw new Error('Non trovo testo da salvare.');
  if (!g.some((r) => /[㐀-鿿]/.test(r.testo)))
    throw new Error(
      'Qui non c’è testo in cinese. Se stai copiando da YouTube, scegli prima la lingua cinese della trascrizione.',
    );
  const t: Testo = { id, righe: await righeDa(g), origine, aggiornato: ora() };
  await db.testi.put(t);
  return t;
}
export const aggiornaTesto = (t: Testo) => db.testi.put({ ...t, aggiornato: ora() });

// ---------- progressi e diario ----------
export async function segnaApertura(c: Contenuto): Promise<void> {
  const p = await db.progressi.get(c.id);
  await db.progressi.put({
    id: c.id,
    ms: p?.ms ?? 0,
    riga: p?.riga ?? 0,
    minuti: p?.minuti ?? 0,
    volte: (p?.volte ?? 0) + 1,
    finito: p?.finito ?? false,
    aperto: ora(),
    aggiornato: ora(),
  });
  await ponte.segnaGiornata('interactive', { attivita: 1 });
}
export async function segnaPunto(
  id: string,
  p: { ms?: number; riga?: number; finito?: boolean; secondi?: number },
): Promise<void> {
  await db.transaction('rw', db.progressi, async () => {
    const x = await db.progressi.get(id);
    if (!x) return;
    await db.progressi.put({
      ...x,
      ms: p.ms ?? x.ms,
      riga: p.riga ?? x.riga,
      finito: x.finito || !!p.finito,
      minuti: x.minuti + (p.secondi ?? 0) / 60,
      aggiornato: ora(),
    });
  });
  if (p.secondi) await ponte.segnaGiornata('interactive', { minuti: p.secondi / 60 });
}
export async function scriviNota(testo: string, contenuto: string | null = null): Promise<void> {
  if (!testo.trim()) return;
  await db.note.put({
    id: nuovoId(),
    giorno: giornoLocale(new Date()),
    testo: testo.trim().slice(0, 4000),
    contenuto,
    aggiornato: ora(),
  });
}

// ---------- invio a Studio ----------
export interface DaInviare {
  tipo: Arrivo['tipo'];
  zh: string;
  pinyin: string;
  glossaEn?: string;
  significatoIt?: string;
  contenuto?: Contenuto | null;
  riga?: Riga | null;
  indice?: number | null;
  ms?: number | null;
}
export async function inviaAStudio(d: DaInviare): Promise<boolean> {
  let glossa = d.glossaEn ?? '';
  if (!glossa && d.tipo === 'parola') {
    const v = await vociDi(d.zh).catch(() => null);
    glossa =
      v?.intera[0]?.defs
        .filter((x) => !x.startsWith('classificatore'))
        .slice(0, 3)
        .join('; ') ?? '';
  }
  const c = d.contenuto;
  const { nuovo } = await ponte.invia({
    tipo: d.tipo,
    zh: d.zh,
    pinyin: d.pinyin,
    glossaEn: glossa,
    significatoIt: d.significatoIt ?? '',
    frase: d.riga ? nudo(d.riga.t) : '',
    frasePinyin: d.riga ? pinyinDi(d.riga.t) : '',
    fraseIt: d.riga?.it ?? '',
    fonte: {
      contenutoId: c?.id ?? '',
      titolo: c ? nudo(c.titolo) : '',
      editore: c?.editore ?? '',
      url: c?.url ?? null,
      tipo: c?.tipo ?? '',
      ms: d.riga?.da ?? d.ms ?? null,
      riga: d.indice ?? null,
    },
  });
  if (nuovo) await ponte.segnaGiornata('interactive', { parole: 1 });
  // Il contenuto resta raggiungibile dal lemma anche quando esce dal catalogo.
  if (c && !c.id.startsWith('l-') && !(await db.salvati.get(c.id))) await salva(c);
  return nuovo;
}

// ---------- versione 1 ----------
const FATTA = 'ih2.migrazioneV1';
export const migrazioneFatta = (): boolean => localStorage.getItem(FATTA) !== null;
export async function applicaV1(p: PianoV1): Promise<number> {
  const testi: Testo[] = [];
  for (const t of p.testi) {
    const g = leggiTrascrizione(t.grezzo);
    if (g.length)
      testi.push({
        id: t.id,
        righe: await righeDa(g).catch(() =>
          g.map((r) => ({ t: [{ t: r.testo, p: [] }], da: r.da, a: r.a })),
        ),
        origine: 'incollato',
        aggiornato: t.aggiornato,
      });
  }
  const salvati = await Promise.all(
    p.salvati.map(async (s) => ({
      ...s,
      contenuto: await completa(s.contenuto).catch(() => s.contenuto),
    })),
  );
  // Solo ciò che manca: quello che c'è già nella versione 2 non si tocca.
  const tavole = [
    [db.salvati, salvati],
    [db.raccolte, p.raccolte],
    [db.vociRaccolte, p.vociRaccolte],
    [db.progressi, p.progressi],
    [db.testi, testi],
    [db.fonti, p.fonti],
    [db.note, p.note],
  ] as const;
  await db.transaction(
    'rw',
    tavole.map(([t]) => t),
    async () => {
      for (const [t, righe] of tavole) {
        const tab = t as unknown as {
          bulkGet(k: string[]): Promise<unknown[]>;
          bulkAdd(r: unknown[]): Promise<unknown>;
        };
        const gia = await tab.bulkGet(righe.map((r) => r.id));
        await tab.bulkAdd(righe.filter((_, i) => !gia[i]));
      }
    },
  );
  await ponte.db.transaction('rw', ponte.db.arrivi, async () => {
    const gia = await ponte.db.arrivi.bulkGet(p.arrivi.map((a) => a.id));
    await ponte.db.arrivi.bulkAdd(p.arrivi.filter((_, i) => !gia[i]));
  });
  ponte.avvisa();
  return quantiV1(p);
}
/** All'avvio: porta i dati della versione 1 presenti in questo browser, una volta sola. */
export async function migraDaV1(): Promise<number> {
  if (migrazioneFatta()) return 0;
  const vecchi = daLocalStorage(localStorage);
  let n = 0;
  if (vecchi) {
    const p = leggiV1(vecchi);
    n = await applicaV1(p);
    if (p.interessi.length) cambia({ interessi: [...new Set([...p.interessi])] });
    if (p.tema || p.pinyin !== null)
      cambiaComuni({
        ...(p.tema ? { tema: p.tema } : {}),
        ...(p.pinyin !== null ? { pinyin: p.pinyin } : {}),
      });
  }
  localStorage.setItem(FATTA, ora());
  return n;
}

// ---------- copia di sicurezza ----------
export async function esporta(): Promise<string> {
  const tab = [
    'salvati',
    'testi',
    'progressi',
    'raccolte',
    'vociRaccolte',
    'note',
    'fonti',
  ] as const;
  const dati = Object.fromEntries(
    await Promise.all(tab.map(async (t) => [t, await db.table(t).toArray()] as const)),
  );
  return JSON.stringify({
    app: 'interactive-hanzi',
    format: 2,
    esportato: ora(),
    dati,
    impostazioni: impostazioni.get(),
    arrivi: await ponte.db.arrivi.toArray(),
    giornate: await ponte.db.giornate.toArray(),
  });
}
export async function importa(testo: string): Promise<number> {
  let f: Record<string, unknown>;
  try {
    f = JSON.parse(testo) as Record<string, unknown>;
  } catch {
    throw new Error('Il file non è un JSON valido.');
  }
  if (f?.app !== 'interactive-hanzi') throw new Error('Non è una copia di Interactive Hanzi.');
  if (f.format === 1) return applicaV1(leggiV1(f));
  if (f.format !== 2)
    throw new Error('Questa copia viene da una versione più nuova: aggiorna l’app.');
  let n = 0;
  const dati = (f.dati ?? {}) as Record<string, { id: string; aggiornato?: string }[]>;
  for (const t of ['salvati', 'testi', 'progressi', 'raccolte', 'vociRaccolte', 'note', 'fonti']) {
    for (const r of Array.isArray(dati[t]) ? dati[t] : []) {
      if (typeof r?.id !== 'string') continue;
      const gia = (await db.table(t).get(r.id)) as { aggiornato?: string } | undefined;
      if (gia && (gia.aggiornato ?? '') >= (r.aggiornato ?? '')) continue;
      await db.table(t).put(r);
      n++;
    }
  }
  if (Array.isArray(f.arrivi)) await ponte.db.arrivi.bulkPut(f.arrivi as Arrivo[]);
  if (Array.isArray(f.giornate))
    for (const g of f.giornate as { id: string }[])
      if (!(await ponte.db.giornate.get(g.id))) await ponte.db.giornate.put(g as never);
  if (f.impostazioni) cambia(f.impostazioni as never);
  ponte.avvisa();
  return n;
}
