// Motore di sincronizzazione delle due app: confronta le righe locali con l'ultima versione nota, scarica, fonde e invia.
// Vince la modifica più recente. File IDENTICO nei due repository. Il server è supabase/hanzi-comune.sql.
import Dexie from 'dexie';
import type { Table } from 'dexie';

export interface RigaRemota {
  app: string;
  tabella: string;
  id: string;
  aggiornato: string;
  eliminato: boolean;
  dispositivo: string;
  dati: unknown;
  seq?: number;
}
export interface RigaLocale {
  tabella: string;
  id: string;
  dati: unknown;
  /** Data di modifica scritta nella riga, se c'è. */
  aggiornato?: string;
  /** La riga non cambia mai dopo la creazione: se è già nota non si ricontrolla. */
  fissa?: boolean;
}
export interface Chiave {
  tabella: string;
  id: string;
}
/** Come il motore legge e scrive i dati di un'app. */
export interface Porta {
  app: string;
  /**
   * Tutte le righe, oppure soltanto quelle indicate. `nota` dice se una riga è già sul server: di quelle fisse
   * basta la chiave, senza rileggerne i dati.
   */
  leggi(
    solo?: readonly Chiave[],
    nota?: (tabella: string, id: string) => boolean,
  ): Promise<RigaLocale[]>;
  /** Applica in una sola transazione le righe arrivate; può fonderle a modo suo. */
  applica(righe: RigaRemota[]): Promise<void>;
  /** Dopo l'ultimo blocco scaricato e prima dell'invio: sistema doppioni e storie intrecciate. */
  fine?(): Promise<void>;
}
export interface Remoto {
  utente(): Promise<string | null>;
  scarica(app: string, dopo: number, limite: number): Promise<RigaRemota[]>;
  invia(righe: RigaRemota[]): Promise<number>;
}

interface Impronta {
  k: string;
  h: string;
  aggiornato: string;
}
class SincroDb extends Dexie {
  impronte!: Table<Impronta, string>;
  stato!: Table<{ k: string; v: unknown }, string>;
  constructor(nome: string) {
    super(nome);
    this.version(1).stores({ impronte: 'k', stato: 'k' });
  }
}

/** JSON con le chiavi in ordine: il server (jsonb) non conserva l'ordine delle chiavi. */
export function canonico(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map((v) => canonico(v === undefined ? null : v)).join(',')}]`;
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(x) ?? 'null';
}
export function impronta(x: unknown): string {
  const s = canonico(x);
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${s.length.toString(36)}`;
}

export type MotivoStop = 'accesso' | 'altro-utente' | 'troppe-eliminazioni';
export class SincroFerma extends Error {
  readonly motivo: MotivoStop;
  constructor(motivo: MotivoStop, dettaglio = '') {
    super(dettaglio || motivo);
    this.motivo = motivo;
  }
}
export interface EsitoSincro {
  scaricate: number;
  inviate: number;
}
const BLOCCO = 400;
/** Millisecondi di lavoro di fila prima di lasciare il passo ai tocchi. */
const RESPIRO = 8;
const chiave = (t: string, id: string) => `${t}\u0000${id}`;

export class MotoreSincro {
  private db: SincroDb;
  private inCorso: Promise<EsitoSincro> | null = null;
  private readonly porta: Porta;
  private readonly remoto: Remoto;
  private readonly dispositivo: string;
  private readonly ora: () => Date;
  constructor(
    porta: Porta,
    remoto: Remoto,
    dispositivo: string,
    opz: { nome?: string; ora?: () => Date } = {},
  ) {
    this.porta = porta;
    this.remoto = remoto;
    this.dispositivo = dispositivo;
    this.db = new SincroDb(opz.nome ?? `hanzi-sincro-${porta.app}`);
    this.ora = opz.ora ?? (() => new Date());
  }
  async stato<T>(k: string): Promise<T | undefined> {
    return (await this.db.stato.get(k))?.v as T | undefined;
  }
  private segna(k: string, v: unknown) {
    return this.db.stato.put({ k, v });
  }
  /** Prima sincronizzazione di questo dispositivo: chi chiama fa prima una copia di sicurezza. */
  async maiFatta(): Promise<boolean> {
    return (await this.stato('ultima')) === undefined;
  }
  /** Dimentica l'account collegato: i dati locali restano, al prossimo giro si fondono con il nuovo. */
  async scollega(): Promise<void> {
    await this.db.transaction('rw', this.db.impronte, this.db.stato, async () => {
      await this.db.impronte.clear();
      await this.db.stato.clear();
    });
  }
  /** Un giro completo; due chiamate insieme fanno un giro solo. */
  sincronizza(opz: { eliminaTutto?: boolean } = {}): Promise<EsitoSincro> {
    this.inCorso ??= this.giro(opz.eliminaTutto ?? false).finally(() => (this.inCorso = null));
    return this.inCorso;
  }

  private async giro(eliminaTutto: boolean): Promise<EsitoSincro> {
    const utente = await this.remoto.utente();
    if (!utente) throw new SincroFerma('accesso');
    const prima = await this.stato<string>('utente');
    if (prima && prima !== utente) throw new SincroFerma('altro-utente');
    if (!prima) await this.segna('utente', utente);

    let scaricate = 0;
    let cursore = (await this.stato<number>('cursore')) ?? 0;
    for (;;) {
      const righe = await this.remoto.scarica(this.porta.app, cursore, BLOCCO);
      if (!righe.length) break;
      scaricate += await this.fondi(righe);
      cursore = Math.max(...righe.map((r) => r.seq ?? cursore));
      await this.segna('cursore', cursore);
      if (righe.length < BLOCCO) break;
    }
    // Si ripete a ogni giro: se il precedente si è interrotto a metà, qui si finisce il lavoro.
    await this.porta.fine?.();

    const modifiche = await this.modifiche(eliminaTutto);
    for (let i = 0; i < modifiche.length; i += BLOCCO) {
      const blocco = modifiche.slice(i, i + BLOCCO);
      await this.remoto.invia(blocco);
      await this.ricorda(blocco);
    }
    await this.segna('ultima', this.ora().toISOString());
    return { scaricate, inviate: modifiche.length };
  }

  private async ricorda(righe: RigaRemota[]) {
    await this.db.impronte.bulkPut(
      righe.map((r) => ({
        k: chiave(r.tabella, r.id),
        h: r.eliminato ? '' : impronta(r.dati),
        aggiornato: r.aggiornato,
      })),
    );
  }

  /** Righe locali cambiate, nuove o eliminate dall'ultimo giro. */
  async modifiche(eliminaTutto = false, solo?: readonly Chiave[]): Promise<RigaRemota[]> {
    const impronte = solo
      ? (await this.db.impronte.bulkGet(solo.map((r) => chiave(r.tabella, r.id)))).filter(
          (x): x is Impronta => !!x,
        )
      : await this.db.impronte.toArray();
    const note = new Map(impronte.map((x) => [x.k, x]));
    const locali = await this.porta.leggi(solo, (t, id) => !!note.get(chiave(t, id))?.h);
    const ora = this.ora().toISOString();
    const out: RigaRemota[] = [];
    const viste = new Set<string>();
    let inizio = performance.now();
    for (const r of locali) {
      if (performance.now() - inizio > RESPIRO) {
        await new Promise((ok) => setTimeout(ok));
        inizio = performance.now();
      }
      const k = chiave(r.tabella, r.id);
      viste.add(k);
      const n = note.get(k);
      if (n && ((r.fissa && n.h !== '') || n.h === impronta(r.dati))) continue;
      // Riga mai vista: vale la sua data (o la più vecchia possibile); riga cambiata: vale adesso.
      const suo =
        r.aggiornato && !Number.isNaN(Date.parse(r.aggiornato))
          ? new Date(r.aggiornato).toISOString()
          : null;
      const aggiornato = n
        ? suo && suo > n.aggiornato
          ? suo
          : ora
        : (suo ?? '1970-01-01T00:00:00.000Z');
      out.push({
        app: this.porta.app,
        tabella: r.tabella,
        id: r.id,
        aggiornato,
        eliminato: false,
        dispositivo: this.dispositivo,
        dati: r.dati,
      });
    }
    const vive = [...note.values()].filter((n) => n.h !== '');
    const sparite = vive.filter((n) => !viste.has(n.k));
    // Se all'improvviso manca gran parte dell'archivio è più probabile un guasto che una scelta: ci si ferma.
    if (!eliminaTutto && sparite.length > 50 && sparite.length > vive.length * 0.3) {
      throw new SincroFerma('troppe-eliminazioni', String(sparite.length));
    }
    for (const s of sparite) {
      const [tabella, id] = s.k.split('\u0000');
      out.push({
        app: this.porta.app,
        tabella,
        id,
        aggiornato: ora,
        eliminato: true,
        dispositivo: this.dispositivo,
        dati: null,
      });
    }
    return out;
  }

  /** Applica le righe del server, tranne quelle che qui sono state modificate più di recente. */
  private async fondi(righe: RigaRemota[]): Promise<number> {
    const mie = new Map(
      (await this.modifiche(true, righe)).map((r) => [chiave(r.tabella, r.id), r]),
    );
    const note = await this.db.impronte.bulkGet(righe.map((r) => chiave(r.tabella, r.id)));
    const daApplicare = righe.filter((r, i) => {
      const mia = mie.get(chiave(r.tabella, r.id));
      // Identica a quella che c'è già (di solito l'ha mandata questo dispositivo): niente da riscrivere.
      if (!mia) return note[i]?.h !== (r.eliminato ? '' : impronta(r.dati));
      if (canonico(mia.dati) === canonico(r.dati) && mia.eliminato === r.eliminato) return true;
      return Date.parse(r.aggiornato) >= Date.parse(mia.aggiornato);
    });
    if (daApplicare.length) await this.porta.applica(daApplicare);
    await this.ricorda(daApplicare);
    return daApplicare.length;
  }
}

/** Porta generica per un database Dexie con una riga per id: usata per il ponte e per Interactive. */
export function portaDexie(
  app: string,
  db: Dexie,
  tabelle: Record<string, { chiave?: string; data?: string }>,
  dopo?: () => void,
): Porta {
  return {
    app,
    async leggi(solo) {
      const out: RigaLocale[] = [];
      for (const [t, o] of Object.entries(tabelle)) {
        const righe = (
          solo
            ? await db.table(t).bulkGet(solo.filter((x) => x.tabella === t).map((x) => x.id))
            : await db.table(t).toArray()
        ) as (Record<string, unknown> | undefined)[];
        for (const r of righe) {
          if (!r) continue;
          out.push({
            tabella: t,
            id: String(r[o.chiave ?? 'id']),
            dati: r,
            aggiornato: r[o.data ?? 'aggiornato'] as string | undefined,
          });
        }
      }
      return out;
    },
    async applica(righe) {
      const note = righe.filter((r) => r.tabella in tabelle);
      const nomi = [...new Set(note.map((r) => r.tabella))];
      if (!nomi.length) return;
      await db.transaction(
        'rw',
        nomi.map((n) => db.table(n)),
        async () => {
          for (const r of note) {
            if (r.eliminato) await db.table(r.tabella).delete(r.id);
            else await db.table(r.tabella).put(r.dati);
          }
        },
      );
      dopo?.();
    },
  };
}
