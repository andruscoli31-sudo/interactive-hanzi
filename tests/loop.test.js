import { describe, it, expect } from 'vitest';
import {
  createLoop,
  isLooping,
  toggleSentence,
  stepSegment,
  segmentPhase,
  wrapTarget,
  loopContains,
  loopRange,
} from '../src/media/loop.js';

const a = { start: 1000, end: 3000 };
const b = { start: 4000, end: 6000 };

describe('ripeti frase', () => {
  it('si attiva e si disattiva con lo stesso comando', () => {
    let l = toggleSentence(createLoop(), a);
    expect(isLooping(l)).toBe(true);
    expect(loopRange(l)).toEqual(a);
    l = toggleSentence(l, b);
    expect(isLooping(l)).toBe(false);
  });
  it('senza frase corrente non fa nulla', () => {
    expect(isLooping(toggleSentence(createLoop(), undefined))).toBe(false);
  });
  it('a fine frase torna all’inizio; prima della fine no', () => {
    const l = toggleSentence(createLoop(), a);
    expect(wrapTarget(l, 2999)).toBeNull();
    expect(wrapTarget(l, 3000)).toBe(1000);
    expect(wrapTarget(l, 3100)).toBe(1000);
    expect(wrapTarget(createLoop(), 99999)).toBeNull();
  });
});

describe('ripeti segmento (3 passi)', () => {
  it('segna inizio → segna fine (ripete) → esce', () => {
    let l = createLoop();
    expect(segmentPhase(l)).toBe('off');
    l = stepSegment(l, a);
    expect(segmentPhase(l)).toBe('pick-end');
    expect(isLooping(l)).toBe(false); // finché non si sceglie la fine non ripete
    l = stepSegment(l, b);
    expect(segmentPhase(l)).toBe('on');
    expect(loopRange(l)).toEqual({ start: 1000, end: 6000 });
    expect(wrapTarget(l, 6000)).toBe(1000);
    l = stepSegment(l, b);
    expect(segmentPhase(l)).toBe('off');
    expect(isLooping(l)).toBe(false);
  });
  it('se la fine è prima dell’inizio, gli estremi si scambiano', () => {
    let l = stepSegment(createLoop(), b);
    l = stepSegment(l, a);
    expect(loopRange(l)).toEqual({ start: 1000, end: 6000 });
  });
  it('segnare lo stesso punto ripete quella frase', () => {
    let l = stepSegment(createLoop(), a);
    l = stepSegment(l, a);
    expect(loopRange(l)).toEqual(a);
  });
  it('attivare "ripeti frase" annulla il segmento (una sola ripetizione alla volta)', () => {
    let l = stepSegment(stepSegment(createLoop(), a), b);
    l = toggleSentence(l, a);
    expect(l.segment).toBeNull();
    expect(loopRange(l)).toEqual(a);
  });
  it('loopContains: i salti fuori dall’intervallo si riconoscono', () => {
    const l = toggleSentence(createLoop(), a);
    expect(loopContains(l, 2000)).toBe(true);
    expect(loopContains(l, 5000)).toBe(false);
    expect(loopContains(createLoop(), 5000)).toBe(true);
  });
});
