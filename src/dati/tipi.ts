// Tipi dei dati di Interactive Hanzi: contenuti, testi, progressi, raccolte, fonti, note.
import type { Parola } from '../core/annota.ts';

export type Tipo =
  | 'video'
  | 'musica'
  | 'notizie'
  | 'blog'
  | 'podcast'
  | 'lettura'
  | 'poesia'
  | 'chengyu'
  | 'classico'
  | 'testo';
export interface Fonte {
  id: string;
  nome: string;
  tipo: Tipo;
  tema: string;
  feed: string;
  sito: string;
  editore: string;
  paese?: string;
  livello?: string;
  studenti?: boolean;
  orientamento?: string;
  immagine?: string;
  mia?: boolean;
}
export interface Contenuto {
  id: string;
  tipo: Tipo;
  tema: string;
  titolo: Parola[];
  titoloIt?: string;
  estratto: Parola[];
  editore: string;
  fonteId: string;
  url: string | null;
  /** Identificativo del video di YouTube. */
  video: string | null;
  /** Identificativo del video di Bilibili. */
  bili?: string | null;
  audio: string | null;
  durata: number | null;
  img: string | null;
  quando: string;
  /** Livello HSK 3.0 stimato (0 = non stimabile). */
  livello: number;
  studenti: boolean;
  /** Il sito non permette di incorporarlo. */
  soloFuori?: boolean;
}
export interface Riga {
  t: Parola[];
  /** Inizio e fine in millisecondi. */
  da?: number;
  a?: number;
  it?: string;
  /** Titolo o autore: non si esercita. */
  capo?: boolean;
}
export interface Testo {
  id: string;
  righe: Riga[];
  origine: 'incollato' | 'file' | 'lrclib' | 'app';
  aggiornato: string;
}
export interface Salvato {
  id: string;
  contenuto: Contenuto;
  aggiornato: string;
}
export interface Progresso {
  id: string;
  ms: number;
  riga: number;
  minuti: number;
  volte: number;
  finito: boolean;
  aperto: string;
  aggiornato: string;
}
export interface Raccolta {
  id: string;
  nome: string;
  padre: string | null;
  colore: string;
  tag: string[];
  ordine: number;
  aggiornato: string;
}
export interface VoceRaccolta {
  id: string;
  raccolta: string;
  contenuto: string;
  ordine: number;
  aggiornato: string;
}
export interface Nota {
  id: string;
  giorno: string;
  testo: string;
  contenuto: string | null;
  aggiornato: string;
}
export const giornoISO = (): string => new Date().toISOString();

export const TEMI: Record<string, string> = {
  impara: 'Per studiare',
  storia: 'Storia',
  cucina: 'Cucina',
  viaggi: 'Viaggi',
  vita: 'Vita quotidiana',
  musica: 'Musica',
  notizie: 'Notizie',
  cultura: 'Cultura',
  scienza: 'Scienza',
  tecnologia: 'Tecnologia',
  documentari: 'Documentari',
  letteratura: 'Letteratura',
  cinema: 'Cinema e serie',
  animazione: 'Animazione',
  commedia: 'Commedia',
  bambini: 'Per bambini',
};
export const TIPI: Record<Tipo, string> = {
  video: 'Video',
  musica: 'Musica',
  podcast: 'Podcast',
  notizie: 'Notizie',
  blog: 'Articoli',
  lettura: 'Letture graduate',
  poesia: 'Poesia',
  chengyu: 'Chengyu',
  classico: 'Classici',
  testo: 'Testi miei',
};
