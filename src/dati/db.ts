// Archivio locale di Interactive Hanzi (IndexedDB con Dexie). Le tabelle sincronizzate hanno `id` e `aggiornato`.
import Dexie from 'dexie';
import type { Table } from 'dexie';
import type {
  Contenuto,
  Fonte,
  Nota,
  Progresso,
  Raccolta,
  Salvato,
  Testo,
  VoceRaccolta,
} from './tipi';

export class InteractiveDb extends Dexie {
  salvati!: Table<Salvato, string>;
  testi!: Table<Testo, string>;
  progressi!: Table<Progresso, string>;
  raccolte!: Table<Raccolta, string>;
  vociRaccolte!: Table<VoceRaccolta, string>;
  note!: Table<Nota, string>;
  fonti!: Table<Fonte & { aggiornato: string }, string>;
  preferenze!: Table<{ id: string; dati: unknown; aggiornato: string }, string>;
  /** Contenuti delle fonti aggiunte dall'utente e contenuti visti: solo su questo dispositivo. */
  cache!: Table<{ id: string; fonte: string; contenuto: Contenuto }, string>;
  registrazioni!: Table<{ id: string; audio: Blob; il: string }, string>;
  constructor(nome = 'interactive-hanzi') {
    super(nome);
    this.version(1).stores({
      salvati: 'id',
      testi: 'id',
      progressi: 'id, aperto',
      raccolte: 'id, ordine',
      vociRaccolte: 'id, raccolta, contenuto',
      note: 'id, giorno',
      fonti: 'id',
      preferenze: 'id',
      cache: 'id, fonte',
      registrazioni: 'id, il',
    });
  }
}
/** Tabelle che viaggiano tra i dispositivi. */
export const SINCRONIZZATE = {
  salvati: {},
  testi: {},
  progressi: {},
  raccolte: {},
  vociRaccolte: {},
  note: {},
  fonti: {},
  preferenze: {},
} as const;
