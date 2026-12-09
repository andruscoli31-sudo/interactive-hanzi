import { describe, it, expect, vi } from 'vitest';
import {
  HtmlMediaAdapter,
  createYouTubeAdapter,
  createExternalAdapter,
  externalLinkAt,
  loadYouTubeApi,
} from '../src/media/adapters.js';

class FakeMedia extends EventTarget {
  currentTime = 0;
  duration = NaN;
  paused = true;
  playbackRate = 1;
  error = null;
  play() {
    this.paused = false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
}

describe('HtmlMediaAdapter', () => {
  it('converte secondi in millisecondi, durata non ancora nota = 0', () => {
    const el = new FakeMedia();
    const a = new HtmlMediaAdapter(el);
    expect(a.durationMs).toBe(0);
    el.duration = 35;
    el.currentTime = 12.5;
    expect(a.durationMs).toBe(35000);
    expect(a.currentMs).toBe(12500);
  });
  it('seek, velocità, play/pause', async () => {
    const el = new FakeMedia();
    const a = new HtmlMediaAdapter(el);
    a.seek(4200);
    expect(el.currentTime).toBeCloseTo(4.2);
    a.seek(-50);
    expect(el.currentTime).toBe(0);
    a.setRate(0.75);
    expect(el.playbackRate).toBe(0.75);
    await a.play();
    expect(a.paused).toBe(false);
    a.pause();
    expect(a.paused).toBe(true);
  });
  it('emette gli eventi e smette dopo destroy()', () => {
    const el = new FakeMedia();
    const a = new HtmlMediaAdapter(el);
    const onTime = vi.fn();
    const onPlay = vi.fn();
    a.on('time', onTime);
    a.on('play', onPlay);
    el.dispatchEvent(new Event('timeupdate'));
    el.dispatchEvent(new Event('seeked'));
    el.play();
    expect(onTime).toHaveBeenCalledTimes(2);
    expect(onPlay).toHaveBeenCalledTimes(1);
    a.destroy();
    el.dispatchEvent(new Event('timeupdate'));
    expect(onTime).toHaveBeenCalledTimes(2);
  });
  it('errore di caricamento del file: evento error con il dettaglio', () => {
    const el = new FakeMedia();
    const a = new HtmlMediaAdapter(el);
    const onError = vi.fn();
    a.on('error', onError);
    el.error = { code: 4 };
    el.dispatchEvent(new Event('error'));
    expect(onError).toHaveBeenCalledWith({ code: 4 });
  });
});

function fakeYT({ failWith = null } = {}) {
  const calls = [];
  class Player {
    constructor(container, opts) {
      this.opts = opts;
      this.state = 2;
      this.t = 0;
      calls.push(opts);
      queueMicrotask(() =>
        failWith ? opts.events.onError({ data: failWith }) : opts.events.onReady(),
      );
    }
    getCurrentTime() {
      return this.t;
    }
    getDuration() {
      return 60;
    }
    getPlayerState() {
      return this.state;
    }
    getPlaybackRate() {
      return 1;
    }
    getAvailablePlaybackRates() {
      return [0.5, 1, 1.5, 2];
    }
    playVideo() {
      this.state = 1;
      this.opts.events.onStateChange({ data: 1 });
    }
    pauseVideo() {
      this.state = 2;
      this.opts.events.onStateChange({ data: 2 });
    }
    seekTo(s) {
      this.t = s;
    }
    setPlaybackRate(r) {
      this.rate = r;
    }
    destroy() {
      this.destroyed = true;
    }
  }
  return { YT: { Player, PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 } }, calls };
}

describe('YouTube (player ufficiale, API simulata)', () => {
  it('usa il dominio youtube-nocookie e l’API IFrame; non chiede nulla d’altro', async () => {
    const { YT, calls } = fakeYT();
    const a = await createYouTubeAdapter({
      container: {},
      videoId: 'abc',
      load: async () => YT,
      origin: 'https://x.test',
    });
    expect(calls[0]).toMatchObject({ videoId: 'abc', host: 'https://www.youtube-nocookie.com' });
    expect(calls[0].playerVars).toMatchObject({ playsinline: 1, rel: 0, origin: 'https://x.test' });
    expect(a.kind).toBe('youtube');
  });
  it('tempo, seek in ms, play/pause e velocità sulla più vicina disponibile', async () => {
    const { YT } = fakeYT();
    const a = await createYouTubeAdapter({ container: {}, videoId: 'abc', load: async () => YT });
    a.seek(12500);
    expect(a.currentMs).toBe(12500);
    expect(a.paused).toBe(true);
    a.play();
    expect(a.paused).toBe(false);
    const onPause = vi.fn();
    a.on('pause', onPause);
    a.pause();
    expect(onPause).toHaveBeenCalled();
    expect(a.durationMs).toBe(60000);
  });
  it('incorporamento non consentito (errore 101/150): rifiuta con reason "no-embed"', async () => {
    for (const code of [101, 150]) {
      const { YT } = fakeYT({ failWith: code });
      await expect(
        createYouTubeAdapter({ container: {}, videoId: 'x', load: async () => YT }),
      ).rejects.toMatchObject({
        reason: 'no-embed',
        code,
      });
    }
  });
  it('altri errori all’avvio: reason "error"; API non raggiungibile: il rifiuto del caricamento si propaga', async () => {
    const { YT } = fakeYT({ failWith: 2 });
    await expect(
      createYouTubeAdapter({ container: {}, videoId: 'x', load: async () => YT }),
    ).rejects.toMatchObject({ reason: 'error' });
    await expect(
      createYouTubeAdapter({
        container: {},
        videoId: 'x',
        load: () => Promise.reject(new Error('api-unavailable')),
      }),
    ).rejects.toThrow('api-unavailable');
  });
  it('loadYouTubeApi: riusa YT già caricato; senza rete rifiuta (script con errore)', async () => {
    const YT = { Player: class {} };
    await expect(loadYouTubeApi({ YT })).resolves.toBe(YT);
    const appended = [];
    const win = {
      document: {
        createElement: () => ({}),
        head: {
          append: (s) => {
            appended.push(s);
            s.onerror();
          },
        },
      },
    };
    await expect(loadYouTubeApi(win)).rejects.toThrow('api-unavailable');
    expect(appended[0].src).toBe('https://www.youtube.com/iframe_api');
  });
});

describe('collegamento esterno (embed non consentito)', () => {
  it('l’adattatore esterno non riproduce ma non rompe nulla', async () => {
    const a = createExternalAdapter('https://esempio.test/v');
    expect(a).toMatchObject({ kind: 'external', canControl: false, url: 'https://esempio.test/v' });
    await expect(a.play()).resolves.toBeUndefined();
    expect(() => {
      a.seek(10);
      a.setRate(2);
      a.on('time', () => {})();
      a.destroy();
    }).not.toThrow();
  });
  it('YouTube: il link porta al secondo giusto; altri siti: link semplice; senza URL: null', () => {
    expect(
      externalLinkAt({ provider: 'youtube', videoId: 'abc', url: 'https://youtu.be/abc' }, 75_900),
    ).toBe('https://www.youtube.com/watch?v=abc&t=75s');
    expect(externalLinkAt({ url: 'https://esempio.test/v' }, 5000)).toBe('https://esempio.test/v');
    expect(externalLinkAt({}, 5000)).toBeNull();
    expect(externalLinkAt(null, 0)).toBeNull();
  });
});
