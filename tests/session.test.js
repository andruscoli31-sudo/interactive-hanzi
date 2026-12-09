import { describe, it, expect, vi } from 'vitest';
import { createSession, RATES } from '../src/reader/session.js';

const cues = [
  { start: 1000, end: 3000 },
  { start: 4000, end: 6000 },
  { start: 7000, end: 9000 },
];

function fakeAdapter() {
  const a = {
    t: 0,
    dur: 10000,
    rate: 1,
    isPaused: true,
    seeks: [],
    get currentMs() {
      return this.t;
    },
    get durationMs() {
      return this.dur;
    },
    get paused() {
      return this.isPaused;
    },
    play() {
      this.isPaused = false;
      return Promise.resolve();
    },
    pause() {
      this.isPaused = true;
    },
    seek(ms) {
      this.seeks.push(ms);
      this.t = ms;
    },
    setRate(r) {
      this.rate = r;
    },
  };
  return a;
}

describe('sessione di lettura', () => {
  it('la frase attiva segue il tempo di riproduzione (sincronizzazione)', () => {
    const ad = fakeAdapter();
    const s = createSession({ adapter: ad, cues });
    const seen = [];
    s.subscribe((st) => seen.push(st.activeIndex));
    for (const t of [500, 1200, 3500, 4100, 7500, 9500]) {
      ad.t = t;
      s.tick();
    }
    expect(seen).toEqual([-1, 0, -1, 1, 2, -1]);
  });
  it('notifica solo quando cambia qualcosa di visibile', () => {
    const ad = fakeAdapter();
    const s = createSession({ adapter: ad, cues });
    const fn = vi.fn();
    s.subscribe(fn);
    ad.t = 1100;
    s.tick();
    ad.t = 1200;
    s.tick(); // stessa frase, stesso secondo
    ad.t = 2100;
    s.tick(); // secondo diverso: cambia
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('play/pausa/toggle', async () => {
    const ad = fakeAdapter();
    const s = createSession({ adapter: ad, cues });
    await s.toggle();
    expect(s.state.playing).toBe(true);
    s.toggle();
    expect(s.state.playing).toBe(false);
  });
  it('salta a una frase (timestamp cliccabile) e limita al fondo', () => {
    const ad = fakeAdapter();
    const s = createSession({ adapter: ad, cues });
    s.seekCue(2);
    expect(ad.t).toBe(7000);
    expect(s.state.activeIndex).toBe(2);
    s.seekMs(999999);
    expect(ad.t).toBe(10000);
    s.seekCue(99); // inesistente: ignorato
    expect(ad.t).toBe(10000);
  });
  it('frase precedente / successiva', () => {
    const ad = fakeAdapter();
    const s = createSession({ adapter: ad, cues });
    ad.t = 4300;
    s.previous();
    expect(ad.t).toBe(1000);
    s.next();
    expect(ad.t).toBe(4000);
    ad.t = 8000;
    s.next(); // ultima: nessun salto
    expect(ad.t).toBe(8000);
  });
  it('velocità: cicla tra i valori disponibili', () => {
    const ad = fakeAdapter();
    const s = createSession({ adapter: ad, cues });
    expect(RATES).toEqual([0.5, 0.75, 1, 1.25, 1.5]);
    s.cycleRate();
    expect(ad.rate).toBe(1.25);
    s.cycleRate();
    s.cycleRate();
    expect(ad.rate).toBe(0.5);
    s.setRate(0.75);
    expect(s.state.rate).toBe(0.75);
  });

  describe('ripetizione', () => {
    it('ripeti frase: a fine frase torna all’inizio, di continuo', () => {
      const ad = fakeAdapter();
      const s = createSession({ adapter: ad, cues });
      ad.t = 4500;
      s.toggleSentenceLoop();
      expect(s.state.loopRange).toEqual({ start: 4000, end: 6000 });
      ad.t = 5990;
      s.tick();
      expect(ad.seeks).toEqual([]);
      ad.t = 6010;
      s.tick();
      expect(ad.seeks).toEqual([4000]);
      expect(s.state.activeIndex).toBe(1);
      ad.t = 6100;
      s.tick();
      expect(ad.seeks).toEqual([4000, 4000]);
    });
    it('ripeti segmento: segna inizio, segna fine, ripete l’intero segmento', () => {
      const ad = fakeAdapter();
      const s = createSession({ adapter: ad, cues });
      ad.t = 1500;
      s.stepSegmentLoop();
      expect(s.state.segmentPhase).toBe('pick-end');
      ad.t = 7500;
      s.stepSegmentLoop();
      expect(s.state.segmentPhase).toBe('on');
      expect(s.state.loopRange).toEqual({ start: 1000, end: 9000 });
      ad.t = 9100;
      s.tick();
      expect(ad.seeks.at(-1)).toBe(1000);
      s.stepSegmentLoop();
      expect(s.state.loopRange).toBeNull();
    });
    it('un salto manuale fuori dall’intervallo annulla la ripetizione; dentro no', () => {
      const ad = fakeAdapter();
      const s = createSession({ adapter: ad, cues });
      ad.t = 4500;
      s.toggleSentenceLoop();
      s.seekMs(4200);
      expect(s.state.loopRange).not.toBeNull();
      s.seekMs(8000);
      expect(s.state.loopRange).toBeNull();
    });
    it('clearLoop', () => {
      const ad = fakeAdapter();
      const s = createSession({ adapter: ad, cues });
      s.toggleSentenceLoop();
      s.clearLoop();
      expect(s.state.loopRange).toBeNull();
    });
  });
});
