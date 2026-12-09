// Adattatori di riproduzione: stessa interfaccia per file audio/video, YouTube (player ufficiale) e collegamento esterno.
//   adapter.kind · currentMs · durationMs · paused · canControl · play() · pause() · seek(ms) · setRate(r)
//   adapter.on(evento, fn) → disattiva · destroy()      eventi: time, play, pause, ended, duration, rate, error
// Se un contenuto non si può incorporare si usa ExternalAdapter: collegamento chiaro, contesto lessicale intatto.

function emitter() {
  const handlers = new Map();
  return {
    on(evt, fn) {
      if (!handlers.has(evt)) handlers.set(evt, new Set());
      handlers.get(evt).add(fn);
      return () => handlers.get(evt)?.delete(fn);
    },
    emit(evt, payload) {
      handlers.get(evt)?.forEach((fn) => fn(payload));
    },
    clear: () => handlers.clear(),
  };
}

/** Elemento <audio> o <video> (file locale o URL diretto). */
export class HtmlMediaAdapter {
  kind = 'html';
  canControl = true;
  #el;
  #bus = emitter();
  #off = [];

  constructor(el) {
    this.#el = el;
    const map = {
      timeupdate: 'time',
      seeked: 'time',
      play: 'play',
      pause: 'pause',
      ended: 'ended',
      durationchange: 'duration',
      loadedmetadata: 'duration',
      ratechange: 'rate',
      error: 'error',
    };
    for (const [domEvt, evt] of Object.entries(map)) {
      const fn = () => this.#bus.emit(evt, evt === 'error' ? el.error : undefined);
      el.addEventListener(domEvt, fn);
      this.#off.push(() => el.removeEventListener(domEvt, fn));
    }
  }
  get currentMs() {
    return this.#el.currentTime * 1000;
  }
  get durationMs() {
    const d = this.#el.duration;
    return Number.isFinite(d) ? d * 1000 : 0;
  }
  get paused() {
    return this.#el.paused;
  }
  get rate() {
    return this.#el.playbackRate;
  }
  play() {
    return this.#el.play();
  }
  pause() {
    this.#el.pause();
  }
  seek(ms) {
    this.#el.currentTime = Math.max(0, ms) / 1000;
  }
  setRate(r) {
    this.#el.playbackRate = r;
  }
  on(evt, fn) {
    return this.#bus.on(evt, fn);
  }
  destroy() {
    this.#off.forEach((f) => f());
    this.#bus.clear();
  }
}

const YT_API = 'https://www.youtube.com/iframe_api';
const YT_NO_EMBED = new Set([101, 150]); // il proprietario non consente l'incorporamento
const YT_LOAD_TIMEOUT_MS = 8000;

/** Carica l'API ufficiale IFrame di YouTube (solo quando si apre un contenuto YouTube). */
export function loadYouTubeApi(win = window) {
  if (win.YT?.Player) return Promise.resolve(win.YT);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('api-unavailable')), YT_LOAD_TIMEOUT_MS);
    const previous = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      previous?.();
      resolve(win.YT);
    };
    const s = win.document.createElement('script');
    s.src = YT_API;
    s.async = true;
    s.onerror = () => {
      clearTimeout(timer);
      reject(new Error('api-unavailable'));
    };
    win.document.head.append(s);
  });
}

/**
 * Player ufficiale YouTube (IFrame API, dominio youtube-nocookie.com).
 * Non estrae nulla da YouTube: serve solo il player; la trascrizione la fornisce l'utente (SRT/VTT).
 * Restituisce una Promise: rifiuta con {reason:'no-embed'|'api-unavailable'|...} se non si può incorporare.
 */
export async function createYouTubeAdapter({ container, videoId, load = loadYouTubeApi, origin }) {
  const YT = await load();
  const bus = emitter();
  let ready;
  const player = await new Promise((resolve, reject) => {
    const p = new YT.Player(container, {
      videoId,
      host: 'https://www.youtube-nocookie.com',
      playerVars: { playsinline: 1, rel: 0, enablejsapi: 1, ...(origin ? { origin } : {}) },
      events: {
        onReady: () => {
          ready = true;
          resolve(p);
        },
        onStateChange: (e) => {
          const S = YT.PlayerState ?? { PLAYING: 1, PAUSED: 2, ENDED: 0 };
          if (e.data === S.PLAYING) bus.emit('play');
          else if (e.data === S.PAUSED) bus.emit('pause');
          else if (e.data === S.ENDED) bus.emit('ended');
        },
        onPlaybackRateChange: () => bus.emit('rate'),
        onError: (e) => {
          const err = { reason: YT_NO_EMBED.has(e.data) ? 'no-embed' : 'error', code: e.data };
          if (ready) bus.emit('error', err);
          else reject(err);
        },
      },
    });
  });
  const nearest = (r) => {
    const rates = player.getAvailablePlaybackRates?.() ?? [r];
    return rates.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));
  };
  return {
    kind: 'youtube',
    canControl: true,
    get currentMs() {
      return (player.getCurrentTime() ?? 0) * 1000;
    },
    get durationMs() {
      return (player.getDuration() ?? 0) * 1000;
    },
    get paused() {
      return player.getPlayerState() !== (YT.PlayerState?.PLAYING ?? 1);
    },
    get rate() {
      return player.getPlaybackRate();
    },
    play: () => player.playVideo(),
    pause: () => player.pauseVideo(),
    seek: (ms) => player.seekTo(Math.max(0, ms) / 1000, true),
    setRate: (r) => player.setPlaybackRate(nearest(r)),
    on: (evt, fn) => bus.on(evt, fn),
    destroy() {
      bus.clear();
      player.destroy?.();
    },
  };
}

/** Nessuna riproduzione nell'app: solo il collegamento all'originale. */
export function createExternalAdapter(url) {
  return {
    kind: 'external',
    canControl: false,
    url,
    currentMs: 0,
    durationMs: 0,
    paused: true,
    rate: 1,
    play: () => Promise.resolve(),
    pause() {},
    seek() {},
    setRate() {},
    on: () => () => {},
    destroy() {},
  };
}

/** Collegamento "apri sull'originale al secondo t", se il fornitore lo permette. */
export function externalLinkAt(content, ms) {
  const url = content?.url;
  if (!url) return null;
  if (content.provider === 'youtube' && content.videoId) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(content.videoId)}&t=${Math.floor(ms / 1000)}s`;
  }
  return url;
}
