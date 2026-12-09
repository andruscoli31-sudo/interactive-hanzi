// Sincronizzazione trascrizione ↔ riproduzione. Logica pura (cue ordinate per inizio).

const LOOKBACK = 6; // cue sovrapposte: quante guardare indietro

/** Indice della cue attiva al tempo `ms`, o -1 se si è in un intervallo senza testo. */
export function findActiveCue(cues, ms) {
  let lo = 0;
  let hi = cues.length - 1;
  let last = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= ms) {
      last = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  for (let i = last; i >= 0 && i > last - LOOKBACK; i--) {
    if (ms < cues[i].end) return i;
  }
  return -1;
}

/** 'past' = già ascoltata, 'active' = in corso, 'future' = successiva. */
export function cueStates(cues, ms) {
  const active = findActiveCue(cues, ms);
  return cues.map((c, i) => {
    if (i === active) return 'active';
    if (active !== -1) return i < active ? 'past' : 'future';
    return c.end <= ms ? 'past' : 'future';
  });
}

/** Indice della cue a cui "appartiene" il tempo: l'attiva, altrimenti l'ultima già iniziata, altrimenti 0. */
export function currentOrLastCue(cues, ms) {
  const a = findActiveCue(cues, ms);
  if (a !== -1) return a;
  let last = -1;
  for (let i = 0; i < cues.length && cues[i].start <= ms; i++) last = i;
  return Math.max(last, 0);
}

const RESTART_AFTER_MS = 1500;

/** Tempo a cui andare con "frase precedente": riparte dall'inizio se la frase è avanzata, altrimenti torna indietro. */
export function previousCueStart(cues, ms) {
  if (!cues.length) return 0;
  const i = currentOrLastCue(cues, ms);
  if (ms - cues[i].start > RESTART_AFTER_MS || i === 0) return cues[i].start;
  return cues[i - 1].start;
}

/** Tempo della frase successiva, o null se non ce ne sono. */
export function nextCueStart(cues, ms) {
  for (const c of cues) if (c.start > ms) return c.start;
  return null;
}
