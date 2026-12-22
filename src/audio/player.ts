// Lettore unico per video di YouTube, audio e voce sintetica: riproduzione, velocità, ciclo A–B, singola riga, minuti ascoltati.
import type { Contenuto, Riga } from '../dati/tipi';
import { crea, impostazioni } from '../dati/stato';
import { parla, zitta } from './voce';

export interface StatoPlayer {
  contenuto: Contenuto | null;
  motore: 'youtube' | 'audio' | 'voce' | null;
  attivo: boolean;
  pronto: boolean;
  ms: number;
  durata: number;
  velocita: number;
  a: number | null;
  b: number | null;
  /** Riga letta dalla voce sintetica. */
  riga: number;
  errore: string | null;
}
const VUOTO: StatoPlayer = {
  contenuto: null,
  motore: null,
  attivo: false,
  pronto: false,
  ms: 0,
  durata: 0,
  velocita: 1,
  a: null,
  b: null,
  riga: -1,
  errore: null,
};
export const player = crea<StatoPlayer>(VUOTO);
const metti = (p: Partial<StatoPlayer>) => player.set({ ...player.get(), ...p });

interface YT {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, avanti: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setPlaybackRate(r: number): void;
  setVolume(v: number): void;
  destroy(): void;
}
interface FinestraYT {
  YT?: { Player: new (el: HTMLElement, o: unknown) => YT };
  onYouTubeIframeAPIReady?: () => void;
}
let yt: YT | null = null;
let audio: HTMLAudioElement | null = null;
let righe: readonly Riga[] = [];
let finoA: number | null = null;
let ripetizioni = 0;
let daMs = 0;
let ultimo = 0;
let ascoltati = 0;
let orologio: ReturnType<typeof setInterval> | null = null;
let quandoFinisce: (() => void) | null = null;

let suMinuto: (c: Contenuto, secondi: number) => void = () => undefined;
let suPosizione: (c: Contenuto, ms: number, finito: boolean) => void = () => undefined;
export function collegaDiario(minuto: typeof suMinuto, posizione: typeof suPosizione): void {
  suMinuto = minuto;
  suPosizione = posizione;
}

let api: Promise<void> | null = null;
function caricaApi(): Promise<void> {
  const w = window as unknown as FinestraYT;
  if (w.YT?.Player) return Promise.resolve();
  return (api ??= new Promise((ok, no) => {
    const prima = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prima?.();
      ok();
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      api = null;
      s.remove();
      no(new Error('YouTube non è raggiungibile: controlla la connessione.'));
    };
    document.head.append(s);
  }));
}

function batti() {
  const s = player.get();
  if (!s.contenuto) return;
  const ora = performance.now();
  if (s.attivo && ultimo) {
    ascoltati += Math.min(1000, ora - ultimo) / 1000;
    if (ascoltati >= 10) {
      suMinuto(s.contenuto, ascoltati);
      ascoltati = 0;
      if (s.motore !== 'voce') suPosizione(s.contenuto, s.ms, false);
    }
  }
  ultimo = ora;
  if (s.motore === 'youtube' && yt && s.pronto)
    metti({ ms: yt.getCurrentTime() * 1000, durata: (yt.getDuration() || 0) * 1000 });
  else if (s.motore === 'audio' && audio)
    metti({
      ms: audio.currentTime * 1000,
      durata: (Number.isFinite(audio.duration) ? audio.duration : (s.contenuto.durata ?? 0)) * 1000,
    });
  const n = player.get();
  if (!n.attivo) return;
  if (finoA !== null && n.ms >= finoA - 30) {
    if (--ripetizioni > 0) vaiA(daMs);
    else {
      const f = quandoFinisce;
      finoA = null;
      quandoFinisce = null;
      pausa();
      f?.();
    }
  } else if (n.a !== null && n.b !== null && (n.ms >= n.b || n.ms < n.a - 400)) vaiA(n.a);
}
function avviaOrologio() {
  ultimo = 0;
  orologio ??= setInterval(batti, 100);
}
function pulisciTutto() {
  const s = player.get();
  if (s.contenuto && ascoltati > 1) suMinuto(s.contenuto, ascoltati);
  if (s.contenuto && s.motore !== 'voce' && s.ms > 0) suPosizione(s.contenuto, s.ms, false);
  ascoltati = 0;
  finoA = null;
  quandoFinisce = null;
  zitta();
  try {
    yt?.destroy();
  } catch {
    /* già tolto dalla pagina */
  }
  yt = null;
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
  }
}

export function chiudi(): void {
  pulisciTutto();
  if (orologio) clearInterval(orologio);
  orologio = null;
  player.set(VUOTO);
}
export function impostaRighe(r: readonly Riga[]): void {
  righe = r;
}

export async function apriVideo(c: Contenuto, posto: HTMLElement, inizio: number): Promise<void> {
  pulisciTutto();
  player.set({
    ...VUOTO,
    contenuto: c,
    motore: 'youtube',
    ms: inizio,
    velocita: impostazioni.get().velocita,
  });
  try {
    await caricaApi();
  } catch (e) {
    metti({ errore: (e as Error).message });
    return;
  }
  if (player.get().contenuto?.id !== c.id || !posto.isConnected) return;
  const el = document.createElement('div');
  posto.replaceChildren(el);
  yt = new (window as unknown as FinestraYT).YT!.Player(el, {
    host: 'https://www.youtube-nocookie.com',
    videoId: c.video,
    width: '100%',
    height: '100%',
    playerVars: {
      playsinline: 1,
      rel: 0,
      cc_load_policy: 0,
      start: Math.floor(inizio / 1000),
      origin: location.origin,
    },
    events: {
      onReady: () => {
        yt?.setPlaybackRate(player.get().velocita);
        yt?.setVolume(impostazioni.get().volMedia);
        metti({ pronto: true, durata: (yt?.getDuration() ?? 0) * 1000 });
      },
      onStateChange: (e: { data: number }) => {
        if (e.data === 0) suPosizione(c, 0, true);
        metti({ attivo: e.data === 1 || e.data === 3 });
      },
      onError: (e: { data: number }) =>
        metti({
          errore:
            e.data === 101 || e.data === 150 || e.data === 153
              ? 'non-incorporabile'
              : 'Questo video non è più disponibile.',
        }),
    },
  });
  avviaOrologio();
}

export function apriAudio(c: Contenuto, inizio: number): void {
  const s = player.get();
  if (s.contenuto?.id === c.id && s.motore === 'audio') return;
  pulisciTutto();
  audio ??= new Audio();
  const a = audio;
  a.preload = 'metadata';
  a.src = c.audio!;
  const v = impostazioni.get().velocita;
  a.defaultPlaybackRate = v;
  a.playbackRate = v;
  a.volume = impostazioni.get().volMedia / 100;
  player.set({
    ...VUOTO,
    contenuto: c,
    motore: 'audio',
    pronto: true,
    ms: inizio,
    durata: (c.durata ?? 0) * 1000,
    velocita: v,
  });
  a.onloadedmetadata = () => {
    if (inizio) a.currentTime = inizio / 1000;
  };
  a.onplay = () => metti({ attivo: true, errore: null });
  a.onpause = () => metti({ attivo: false });
  a.onended = () => {
    metti({ attivo: false });
    suPosizione(c, 0, true);
  };
  a.onerror = () =>
    a.getAttribute('src') &&
    metti({
      attivo: false,
      errore: 'L’audio non si carica: controlla la connessione o aprilo sul sito.',
    });
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: c.titolo.map((p) => p.t).join(''),
      artist: c.editore,
      album: 'Interactive Hanzi',
      artwork: c.img ? [{ src: c.img }] : [],
    });
    navigator.mediaSession.setActionHandler('play', suona);
    navigator.mediaSession.setActionHandler('pause', pausa);
    navigator.mediaSession.setActionHandler('seekbackward', () => salta(-1));
    navigator.mediaSession.setActionHandler('seekforward', () => salta(1));
  }
  avviaOrologio();
}

/** Testi senza audio: li legge la voce sintetica, riga per riga. */
export function apriVoce(c: Contenuto, riga: number): void {
  const s = player.get();
  if (s.contenuto?.id === c.id && s.motore === 'voce') return;
  pulisciTutto();
  player.set({
    ...VUOTO,
    contenuto: c,
    motore: 'voce',
    pronto: true,
    riga: Math.max(0, riga),
    velocita: impostazioni.get().velVoce,
  });
  avviaOrologio();
}
async function leggiDa(i: number) {
  for (let k = i; k < righe.length; k++) {
    metti({ attivo: true, riga: k });
    const id = player.get().contenuto?.id;
    const tutto = await parla(righe[k].t.map((p) => p.t).join(''), player.get().velocita);
    const s = player.get();
    if (s.contenuto?.id !== id || !tutto) {
      if (s.contenuto?.id === id && s.riga === k) metti({ attivo: false });
      return;
    }
    suPosizione(s.contenuto!, 0, k === righe.length - 1);
    if (s.a !== null && s.b !== null && k >= s.b) k = s.a - 1;
  }
  metti({ attivo: false, riga: 0 });
}

export function suona(): void {
  const s = player.get();
  if (s.motore === 'youtube') yt?.playVideo();
  else if (s.motore === 'audio') void audio?.play().catch(() => metti({ attivo: false }));
  else if (s.motore === 'voce') void leggiDa(s.riga);
}
export function pausa(): void {
  const s = player.get();
  if (s.motore === 'youtube') yt?.pauseVideo();
  else if (s.motore === 'audio') audio?.pause();
  else if (s.motore === 'voce') {
    zitta();
    metti({ attivo: false });
  }
}
export const alterna = (): void => {
  finoA = null;
  quandoFinisce = null;
  if (player.get().attivo) pausa();
  else suona();
};
export function vaiA(ms: number): void {
  const s = player.get();
  const t = Math.max(0, ms);
  if (s.motore === 'youtube') yt?.seekTo(t / 1000, true);
  else if (s.motore === 'audio' && audio) audio.currentTime = t / 1000;
  metti({ ms: t });
}
export function salta(verso: 1 | -1): void {
  const s = player.get();
  if (s.motore === 'voce') return vaiRiga(s.riga + verso);
  finoA = null;
  vaiA(s.ms + verso * impostazioni.get().salto * 1000);
}
export function vaiRiga(i: number, suonala = player.get().attivo): void {
  const s = player.get();
  const k = Math.min(righe.length - 1, Math.max(0, i));
  if (k < 0) return;
  finoA = null;
  if (s.motore === 'voce') {
    zitta();
    metti({ riga: k, attivo: false });
    if (suonala) void leggiDa(k);
  } else if (righe[k].da !== undefined) {
    vaiA(righe[k].da!);
    if (suonala) suona();
  }
}
/** Suona una sola riga, `volte` volte; se non ha orario la legge la voce sintetica. */
export function soloRiga(i: number, volte = 1, dopo?: () => void): void {
  const r = righe[i];
  const s = player.get();
  if (!r) return;
  if (s.motore && s.motore !== 'voce' && r.da !== undefined && r.a !== undefined) {
    daMs = Math.max(0, r.da - 80);
    finoA = r.a;
    ripetizioni = volte;
    quandoFinisce = dopo ?? null;
    vaiA(daMs);
    suona();
    return;
  }
  void (async () => {
    metti({ riga: i });
    for (let k = 0; k < volte; k++) if (!(await parla(r.t.map((p) => p.t).join('')))) return;
    dopo?.();
  })();
}
export function cambiaVelocita(v: number): void {
  yt?.setPlaybackRate(v);
  if (audio) audio.playbackRate = v;
  metti({ velocita: v });
}
export function volumeCambiato(): void {
  const v = impostazioni.get().volMedia;
  yt?.setVolume(v);
  if (audio) audio.volume = v / 100;
}
/** Ciclo A–B: primo tocco segna A, secondo B, terzo lo toglie. Con la voce A e B sono numeri di riga. */
export function segnaAB(): void {
  const s = player.get();
  const p = s.motore === 'voce' ? s.riga : s.ms;
  if (s.a === null) metti({ a: p, b: null });
  else if (s.b === null && p >= s.a + (s.motore === 'voce' ? 0 : 500)) metti({ b: p });
  else metti({ a: null, b: null });
}
