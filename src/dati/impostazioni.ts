// Registro delle impostazioni: valori predefiniti, controlli e profili. Ogni voce ha un effetto reale nell'app. Logica pura.
import type { Tipo } from './tipi';

export const COLORI = {
  giada: 'Giada',
  cobalto: 'Cobalto',
  peonia: 'Peonia',
  prugna: 'Prugna',
  terracotta: 'Terracotta',
} as const;
export const CARATTERI = {
  serif: 'Song 宋体',
  sans: 'Hei 黑体',
  kai: 'Kai 楷体',
} as const;
export const SEZIONI = {
  apertura: 'Il piatto del giorno',
  continua: 'Riprendi da qui',
  parole: 'Le parole di oggi',
  carta: 'La carta di oggi',
  letture: 'Letture al tuo livello',
  notizie: 'Notizie dal mondo',
  poesia: 'Una poesia',
  musica: 'Musica',
  podcast: 'Da ascoltare',
  diario: 'Il tuo diario',
} as const;
export type Sezione = keyof typeof SEZIONI;
export const VOCI_BARRA = {
  sala: 'Sala',
  scopri: 'Scopri',
  letture: 'Letture',
  raccolte: 'Raccolte',
  io: 'Io',
  cerca: 'Cerca',
  arrivi: 'Inviate',
} as const;
export type VoceBarra = keyof typeof VOCI_BARRA;

export interface Impostazioni {
  livello: number;
  interessi: string[];
  colore: keyof typeof COLORI;
  carattere: keyof typeof CARATTERI;
  corpo: number;
  interlinea: number;
  densita: 'ariosa' | 'raccolta';
  animazioni: boolean;
  home: Sezione[];
  barra: VoceBarra[];
  pinyin: 'sempre' | 'nuove' | 'tocco';
  traduzione: 'nascosta' | 'tocco' | 'sempre';
  toni: boolean;
  stati: boolean;
  velocita: number;
  salto: number;
  segui: boolean;
  ripeti: number;
  pausa: number;
  suoni: boolean;
  volInterfaccia: number;
  volVoce: number;
  volMedia: number;
  voce: string;
  velVoce: number;
  tipi: Tipo[];
  fontiSpente: string[];
  soloLivello: boolean;
  tutorial: 'da-fare' | 'percorso' | 'fatto';
  visti: string[];
}
export const PREDEFINITE: Impostazioni = {
  livello: 3,
  interessi: ['cucina', 'storia', 'musica', 'viaggi'],
  colore: 'giada',
  carattere: 'serif',
  corpo: 25,
  interlinea: 1.5,
  densita: 'ariosa',
  animazioni: true,
  home: [
    'apertura',
    'continua',
    'parole',
    'carta',
    'letture',
    'notizie',
    'poesia',
    'musica',
    'podcast',
    'diario',
  ],
  barra: ['sala', 'scopri', 'letture', 'raccolte', 'io'],
  pinyin: 'sempre',
  traduzione: 'tocco',
  toni: false,
  stati: true,
  velocita: 1,
  salto: 5,
  segui: true,
  ripeti: 2,
  pausa: 1.5,
  suoni: true,
  volInterfaccia: 70,
  volVoce: 100,
  volMedia: 100,
  voce: '',
  velVoce: 0.85,
  tipi: [
    'video',
    'musica',
    'podcast',
    'notizie',
    'blog',
    'lettura',
    'poesia',
    'chengyu',
    'classico',
  ],
  fontiSpente: [],
  soloLivello: false,
  tutorial: 'da-fare',
  visti: [],
};

export function pulisci(x: unknown): Impostazioni {
  const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const out = structuredClone(PREDEFINITE) as unknown as Record<string, unknown>;
  const num: Record<string, [number, number]> = {
    livello: [1, 9],
    corpo: [18, 42],
    interlinea: [1.2, 2.2],
    velocita: [0.5, 2],
    salto: [2, 30],
    ripeti: [1, 10],
    pausa: [0.5, 5],
    volInterfaccia: [0, 100],
    volVoce: [0, 100],
    volMedia: [0, 100],
    velVoce: [0.5, 1.3],
  };
  const uno: Record<string, readonly string[]> = {
    colore: Object.keys(COLORI),
    carattere: Object.keys(CARATTERI),
    densita: ['ariosa', 'raccolta'],
    pinyin: ['sempre', 'nuove', 'tocco'],
    traduzione: ['nascosta', 'tocco', 'sempre'],
    tutorial: ['da-fare', 'percorso', 'fatto'],
  };
  const liste: Record<string, readonly string[] | null> = {
    home: Object.keys(SEZIONI),
    barra: Object.keys(VOCI_BARRA),
    interessi: null,
    tipi: null,
    fontiSpente: null,
    visti: null,
  };
  for (const [k, d] of Object.entries(out)) {
    const v = r[k];
    if (v === undefined) continue;
    if (k in num) {
      const [a, b] = num[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(b, Math.max(a, v));
    } else if (k in uno) {
      if (uno[k].includes(v as string)) out[k] = v;
    } else if (k in liste) {
      if (Array.isArray(v)) {
        const s = [...new Set(v.filter((y): y is string => typeof y === 'string'))];
        out[k] = liste[k] ? s.filter((y) => liste[k]!.includes(y)) : s;
      }
    } else if (typeof v === typeof d) out[k] = v;
  }
  // La barra ha sempre da 3 a 5 voci e contiene sempre «Io», dove stanno le impostazioni.
  let barra = out.barra as string[];
  if (!barra.includes('io')) barra = [...barra.slice(0, 4), 'io'];
  for (const v of PREDEFINITE.barra) if (barra.length < 3 && !barra.includes(v)) barra.unshift(v);
  out.barra = barra.slice(0, 5).includes('io') ? barra.slice(0, 5) : [...barra.slice(0, 4), 'io'];
  return out as unknown as Impostazioni;
}

/** Gruppi per «ripristina»: solo le voci di quel gruppo tornano al valore predefinito. */
export const GRUPPI: Record<string, (keyof Impostazioni)[]> = {
  aspetto: ['colore', 'carattere', 'corpo', 'interlinea', 'densita', 'animazioni'],
  home: ['home'],
  barra: ['barra'],
  lettura: ['pinyin', 'traduzione', 'toni', 'stati'],
  player: ['velocita', 'salto', 'segui', 'ripeti', 'pausa'],
  suoni: ['suoni', 'volInterfaccia', 'volVoce', 'volMedia', 'voce', 'velVoce'],
  contenuti: ['livello', 'interessi', 'tipi', 'fontiSpente', 'soloLivello'],
};
/** Voci che non fanno parte di un profilo salvato. */
export const FUORI_PROFILO: (keyof Impostazioni)[] = ['tutorial', 'visti'];

export interface Profilo {
  nome: string;
  valori: Partial<Impostazioni>;
}
export const PROFILI_PRONTI: Profilo[] = [
  {
    nome: 'Studio con calma',
    valori: {
      pinyin: 'sempre',
      traduzione: 'tocco',
      velocita: 0.75,
      ripeti: 3,
      stati: true,
      corpo: 28,
      densita: 'ariosa',
    },
  },
  {
    nome: 'Solo cinese',
    valori: { pinyin: 'tocco', traduzione: 'nascosta', velocita: 1, stati: false, corpo: 26 },
  },
  {
    nome: 'In viaggio',
    valori: {
      densita: 'raccolta',
      corpo: 23,
      home: ['continua', 'podcast', 'carta', 'musica', 'notizie'],
      velocita: 1,
      suoni: false,
    },
  },
];
export const profiloDa = (nome: string, i: Impostazioni): Profilo => {
  const valori: Partial<Impostazioni> = structuredClone(i);
  for (const k of FUORI_PROFILO) delete valori[k];
  return { nome, valori };
};
