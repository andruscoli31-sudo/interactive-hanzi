// Deposito comune sul dispositivo: IndexedDB «hanzi-ponte» (stessa origine) e avvisi immediati tra le due app. File IDENTICO nei due repository.
import Dexie from 'dexie';
import type { Table } from 'dexie';
import { daDecidere, leggiArrivo } from './contratto';
import type { Arrivo, EsitoArrivo, Giornata, Ricevuta, StatoLemma, Vetrina } from './contratto';

export class PonteDb extends Dexie {
  arrivi!: Table<Arrivo, string>;
  ricevute!: Table<Ricevuta, string>;
  stati!: Table<StatoLemma, string>;
  giornate!: Table<Giornata, string>;
  vetrina!: Table<Vetrina, string>;
  constructor(nome = 'hanzi-ponte') {
    super(nome);
    this.version(1).stores({
      arrivi: 'id, zh, creatoIl',
      ricevute: 'id, arrivoId, lemmaId',
      stati: 'zh, lemmaId',
      giornate: 'id, giorno',
      vetrina: 'id',
    });
  }
}

export const nuovoId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

const CHIAVE_DISPOSITIVO = 'hanzi.dispositivo';
/** Identificativo di questo dispositivo, comune alle due app. */
export function idDispositivo(): string {
  try {
    let id = localStorage.getItem(CHIAVE_DISPOSITIVO);
    if (!id) localStorage.setItem(CHIAVE_DISPOSITIVO, (id = nuovoId()));
    return id;
  } catch {
    return 'senza-memoria';
  }
}

type Ascolto = () => void;

export class Ponte {
  readonly db: PonteDb;
  private canale: BroadcastChannel | null = null;
  private ascolti = new Set<Ascolto>();

  constructor(nome = 'hanzi-ponte') {
    this.db = new PonteDb(nome);
    if (typeof BroadcastChannel !== 'undefined') {
      this.canale = new BroadcastChannel(nome);
      this.canale.onmessage = () => this.ascolti.forEach((f) => f());
    }
  }
  /** Avvisa quando qualcosa cambia, da questa app o dall'altra. */
  ascolta(f: Ascolto): () => void {
    this.ascolti.add(f);
    return () => this.ascolti.delete(f);
  }
  avvisa(): void {
    this.canale?.postMessage(1);
    this.ascolti.forEach((f) => f());
  }
  chiudi(): void {
    this.canale?.close();
    this.db.close();
  }

  // ---------- Interactive scrive ----------
  /** Aggiunge un arrivo. Lo stesso incontro (parola, contenuto, punto) non si ripete. */
  async invia(
    dati: Omit<Arrivo, 'id' | 'v' | 'creatoIl' | 'dispositivo'> & {
      id?: string;
      creatoIl?: string;
    },
  ): Promise<{ arrivo: Arrivo; nuovo: boolean }> {
    const a = leggiArrivo({
      ...dati,
      id: dati.id ?? nuovoId(),
      v: 1,
      creatoIl: dati.creatoIl ?? new Date().toISOString(),
      dispositivo: idDispositivo(),
    });
    if (!a) throw new Error('Parola o frase non valida');
    const esito = await this.db.transaction('rw', this.db.arrivi, async () => {
      const uguali = await this.db.arrivi.where('zh').equals(a.zh).toArray();
      const gia = uguali.find(
        (x) =>
          x.id === a.id ||
          (x.tipo === a.tipo &&
            x.fonte.contenutoId === a.fonte.contenutoId &&
            x.frase === a.frase &&
            x.fonte.riga === a.fonte.riga &&
            x.pinyin === a.pinyin),
      );
      if (gia) return { arrivo: gia, nuovo: false };
      await this.db.arrivi.add(a);
      return { arrivo: a, nuovo: true };
    });
    if (esito.nuovo) this.avvisa();
    return esito;
  }

  // ---------- Studio scrive ----------
  async rispondi(
    arrivoIds: readonly string[],
    esito: EsitoArrivo,
    lemmaId: string | null,
  ): Promise<void> {
    // Sempre dopo le risposte già date agli stessi arrivi, anche con l'orologio fermo o tornato indietro.
    const prima = await this.db.ricevute.where('arrivoId').anyOf(arrivoIds).toArray();
    const ultima = Math.max(0, ...prima.map((r) => Date.parse(r.il)));
    const il = new Date(Math.max(Date.now(), ultima + 1)).toISOString();
    await this.db.ricevute.bulkAdd(
      arrivoIds.map((arrivoId) => ({
        id: nuovoId(),
        v: 1 as const,
        arrivoId,
        esito,
        lemmaId,
        il,
        dispositivo: idDispositivo(),
      })),
    );
    this.avvisa();
  }
  /** Sostituisce la fotografia dei lemmi; avvisa solo se è cambiata. */
  async scriviStati(stati: readonly StatoLemma[]): Promise<boolean> {
    const prima = new Map((await this.db.stati.toArray()).map((s) => [s.zh, JSON.stringify(s)]));
    const cambiati = stati.filter((s) => prima.get(s.zh) !== JSON.stringify(s));
    const ora = new Set(stati.map((s) => s.zh));
    const via = [...prima.keys()].filter((z) => !ora.has(z));
    if (!cambiati.length && !via.length) return false;
    await this.db.transaction('rw', this.db.stati, async () => {
      await this.db.stati.bulkPut(cambiati);
      await this.db.stati.bulkDelete(via);
    });
    this.avvisa();
    return true;
  }

  // ---------- letture ----------
  async inAttesa(): Promise<Arrivo[]> {
    const [a, r] = await Promise.all([this.db.arrivi.toArray(), this.db.ricevute.toArray()]);
    return daDecidere(a, r);
  }
  /** Tutti gli incontri di una parola, anche dentro le frasi, dal più recente. */
  async incontri(zh: string): Promise<Arrivo[]> {
    const tutti = await this.db.arrivi.toArray();
    return tutti
      .filter((a) => a.zh === zh || a.frase.includes(zh))
      .sort((a, b) => b.creatoIl.localeCompare(a.creatoIl));
  }
  async segnaGiornata(
    app: Giornata['app'],
    piu: { minuti?: number; attivita?: number; parole?: number },
    adesso = new Date(),
  ): Promise<void> {
    const giorno = giornoLocale(adesso);
    const dispositivo = idDispositivo();
    const id = `${app}:${giorno}:${dispositivo}`;
    await this.db.transaction('rw', this.db.giornate, async () => {
      const g = await this.db.giornate.get(id);
      await this.db.giornate.put({
        id,
        app,
        giorno,
        dispositivo,
        minuti: (g?.minuti ?? 0) + (piu.minuti ?? 0),
        attivita: (g?.attivita ?? 0) + (piu.attivita ?? 0),
        parole: (g?.parole ?? 0) + (piu.parole ?? 0),
        aggiornato: adesso.toISOString(),
      });
    });
  }
}

export const giornoLocale = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
