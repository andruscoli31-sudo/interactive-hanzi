// Sessione di lettura: collega adattatore di riproduzione, cue e ripetizione. Nessun DOM (testata con adattatori finti).
// Chi la usa chiama tick() a ogni frame mentre si riproduce (requestAnimationFrame) e dopo ogni evento 'time'.
import { findActiveCue, currentOrLastCue, previousCueStart, nextCueStart } from '../media/sync.js';
import {
  createLoop,
  toggleSentence,
  stepSegment,
  wrapTarget,
  loopContains,
  loopRange,
  segmentPhase,
} from '../media/loop.js';

export const RATES = [0.5, 0.75, 1, 1.25, 1.5];

export function createSession({ adapter, cues }) {
  const listeners = new Set();
  let loop = createLoop();
  let active = -1;
  let lastEmitted = '';

  const snapshot = () => ({
    timeMs: adapter.currentMs,
    durationMs: adapter.durationMs,
    activeIndex: active,
    playing: !adapter.paused,
    rate: adapter.rate ?? 1,
    loop,
    segmentPhase: segmentPhase(loop),
    loopRange: loopRange(loop),
  });
  // Notifica solo se cambia qualcosa di visibile (frase attiva, stato, velocità, ripetizione, secondo corrente).
  const emit = (force = false) => {
    const s = snapshot();
    const sig = [
      s.activeIndex,
      s.playing,
      s.rate,
      JSON.stringify(s.loop),
      Math.floor(s.timeMs / 1000),
      s.durationMs,
    ].join('|');
    if (!force && sig === lastEmitted) return;
    lastEmitted = sig;
    listeners.forEach((fn) => fn(s));
  };

  const dropLoopIfOutside = (ms) => {
    if (!loopContains(loop, ms)) loop = createLoop();
  };

  const api = {
    cues,
    get state() {
      return snapshot();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    tick() {
      const ms = adapter.currentMs;
      const target = wrapTarget(loop, ms);
      if (target !== null) adapter.seek(target);
      active = findActiveCue(cues, target ?? ms);
      emit();
    },
    play: () => adapter.play(),
    pause: () => adapter.pause(),
    toggle: () => (adapter.paused ? adapter.play() : adapter.pause()),
    /** Salto richiesto dall'utente. Se esce dall'intervallo ripetuto, la ripetizione si annulla. */
    seekMs(ms) {
      const t = Math.max(0, adapter.durationMs ? Math.min(ms, adapter.durationMs) : ms);
      adapter.seek(t);
      dropLoopIfOutside(t);
      active = findActiveCue(cues, t);
      emit(true);
    },
    seekCue(i) {
      if (cues[i]) api.seekMs(cues[i].start);
    },
    previous: () => api.seekMs(previousCueStart(cues, adapter.currentMs)),
    next() {
      const t = nextCueStart(cues, adapter.currentMs);
      if (t !== null) api.seekMs(t);
    },
    setRate(r) {
      adapter.setRate(r);
      emit(true);
    },
    cycleRate() {
      const i = RATES.findIndex((r) => Math.abs(r - (adapter.rate ?? 1)) < 0.01);
      api.setRate(RATES[(i + 1) % RATES.length]);
    },
    /** Ripete la frase corrente (o la frase in cui ci si trova). */
    toggleSentenceLoop() {
      const i = currentOrLastCue(cues, adapter.currentMs);
      loop = toggleSentence(loop, cues[i]);
      emit(true);
    },
    /** Segmento A→B in tre passi: inizio, fine, esci. */
    stepSegmentLoop() {
      const i = currentOrLastCue(cues, adapter.currentMs);
      loop = stepSegment(loop, cues[i]);
      emit(true);
    },
    clearLoop() {
      loop = createLoop();
      emit(true);
    },
  };
  active = findActiveCue(cues, adapter.currentMs);
  return api;
}
