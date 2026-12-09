// Ripetizione di una frase o di un segmento (A→B). Logica pura: lo stato è un oggetto semplice.
//
// frase:    loop = { sentence: {start,end} }
// segmento: tre passi con lo stesso comando: segna inizio → segna fine (ripete) → esci.

export const createLoop = () => ({ sentence: null, segmentStart: null, segment: null });

export const isLooping = (l) => Boolean(l.sentence || l.segment);

/** Intervallo che sta ripetendo, o null. Il segmento ha la precedenza sulla frase. */
export const loopRange = (l) => l.segment ?? l.sentence ?? null;

export function toggleSentence(loop, cue) {
  if (loop.sentence) return { ...loop, sentence: null };
  if (!cue) return loop;
  // Attivare la frase annulla un segmento in corso: una sola ripetizione alla volta.
  return { sentence: { start: cue.start, end: cue.end }, segmentStart: null, segment: null };
}

/**
 * Comando "segmento", `cue` = frase corrente. Tre usi di seguito:
 * 1° segna l'inizio (inizio della frase) · 2° segna la fine (fine della frase; se è prima, si scambiano) e ripete · 3° esce.
 */
export function stepSegment(loop, cue) {
  const phase = segmentPhase(loop);
  if (phase === 'on') return createLoop();
  if (!cue) return loop;
  if (phase === 'off') {
    return { sentence: null, segmentStart: { start: cue.start, end: cue.end }, segment: null };
  }
  const a = loop.segmentStart;
  return {
    sentence: null,
    segmentStart: null,
    segment: { start: Math.min(a.start, cue.start), end: Math.max(a.end, cue.end) },
  };
}

/** Fase del comando segmento, per etichetta e stato: 'off' | 'pick-end' | 'on'. */
export function segmentPhase(loop) {
  if (loop.segment) return 'on';
  if (loop.segmentStart) return 'pick-end';
  return 'off';
}

/** Se il tempo ha superato la fine dell'intervallo, restituisce dove tornare; altrimenti null. */
export function wrapTarget(loop, ms) {
  const r = loopRange(loop);
  if (!r) return null;
  return ms >= r.end ? r.start : null;
}

export const loopContains = (loop, ms) => {
  const r = loopRange(loop);
  return !r || (ms >= r.start && ms <= r.end);
};
