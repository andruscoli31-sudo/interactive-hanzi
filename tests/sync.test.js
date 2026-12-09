import { describe, it, expect } from 'vitest';
import {
  findActiveCue,
  cueStates,
  currentOrLastCue,
  previousCueStart,
  nextCueStart,
} from '../src/media/sync.js';

const cues = [
  { start: 1000, end: 3000 },
  { start: 4000, end: 6000 },
  { start: 6000, end: 9000 },
];

describe('findActiveCue', () => {
  it('trova la cue in corso, inclusi gli estremi di inizio e escludendo la fine', () => {
    expect(findActiveCue(cues, 1000)).toBe(0);
    expect(findActiveCue(cues, 2999)).toBe(0);
    expect(findActiveCue(cues, 3000)).toBe(-1);
    expect(findActiveCue(cues, 6000)).toBe(2);
  });
  it('-1 prima della prima cue, negli intervalli e dopo l’ultima', () => {
    expect(findActiveCue(cues, 0)).toBe(-1);
    expect(findActiveCue(cues, 3500)).toBe(-1);
    expect(findActiveCue(cues, 9000)).toBe(-1);
    expect(findActiveCue([], 100)).toBe(-1);
  });
  it('cue sovrapposte: resta attiva quella ancora in corso', () => {
    const o = [
      { start: 0, end: 10000 },
      { start: 2000, end: 3000 },
    ];
    expect(findActiveCue(o, 2500)).toBe(1);
    expect(findActiveCue(o, 5000)).toBe(0);
  });
});

describe('cueStates: già ascoltate / in corso / successive', () => {
  it('con una cue attiva', () => {
    expect(cueStates(cues, 4500)).toEqual(['past', 'active', 'future']);
  });
  it('in un intervallo senza testo: distingue ancora passato e futuro', () => {
    expect(cueStates(cues, 3500)).toEqual(['past', 'future', 'future']);
  });
  it('all’inizio tutte successive, alla fine tutte ascoltate', () => {
    expect(cueStates(cues, 0)).toEqual(['future', 'future', 'future']);
    expect(cueStates(cues, 99999)).toEqual(['past', 'past', 'past']);
  });
});

describe('navigazione tra frasi', () => {
  it('currentOrLastCue', () => {
    expect(currentOrLastCue(cues, 0)).toBe(0);
    expect(currentOrLastCue(cues, 3500)).toBe(0);
    expect(currentOrLastCue(cues, 7000)).toBe(2);
  });
  it('frase precedente: prima riparte dall’inizio, poi torna indietro', () => {
    expect(previousCueStart(cues, 5600)).toBe(4000); // avanzata > 1,5 s: riparte
    expect(previousCueStart(cues, 4500)).toBe(1000); // appena iniziata: precedente
    expect(previousCueStart(cues, 1200)).toBe(1000); // prima frase: resta
    expect(previousCueStart([], 10)).toBe(0);
  });
  it('frase successiva, null all’ultima', () => {
    expect(nextCueStart(cues, 1500)).toBe(4000);
    expect(nextCueStart(cues, 6500)).toBeNull();
  });
});
