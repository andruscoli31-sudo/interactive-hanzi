import { describe, it, expect } from 'vitest';
import { nextPosition } from '../src/reader/roving.js';

const rows = [3, 5, 2, 4]; // elementi per riga (timestamp + parole)

describe('navigazione con le frecce nella trascrizione', () => {
  it('destra/sinistra restano nella riga e si fermano ai bordi', () => {
    expect(nextPosition(rows, { row: 1, col: 1 }, 'ArrowRight')).toEqual({ row: 1, col: 2 });
    expect(nextPosition(rows, { row: 1, col: 4 }, 'ArrowRight')).toEqual({ row: 1, col: 4 });
    expect(nextPosition(rows, { row: 1, col: 0 }, 'ArrowLeft')).toEqual({ row: 1, col: 0 });
  });
  it('su/giù cambiano frase mantenendo la colonna, limitata alla lunghezza della riga', () => {
    expect(nextPosition(rows, { row: 1, col: 4 }, 'ArrowDown')).toEqual({ row: 2, col: 1 });
    expect(nextPosition(rows, { row: 1, col: 3 }, 'ArrowUp')).toEqual({ row: 0, col: 2 });
    expect(nextPosition(rows, { row: 0, col: 1 }, 'ArrowUp')).toEqual({ row: 0, col: 1 });
    expect(nextPosition(rows, { row: 3, col: 1 }, 'ArrowDown')).toEqual({ row: 3, col: 1 });
  });
  it('Home/End e PagUp/PagGiù', () => {
    expect(nextPosition(rows, { row: 1, col: 2 }, 'Home')).toEqual({ row: 1, col: 0 });
    expect(nextPosition(rows, { row: 1, col: 2 }, 'End')).toEqual({ row: 1, col: 4 });
    expect(nextPosition(rows, { row: 0, col: 2 }, 'PageDown')).toEqual({ row: 3, col: 0 });
    expect(nextPosition(rows, { row: 3, col: 2 }, 'PageUp')).toEqual({ row: 0, col: 0 });
  });
  it('tasti sconosciuti, posizioni fuori limite e trascrizione vuota non rompono nulla', () => {
    expect(nextPosition(rows, { row: 1, col: 1 }, 'x')).toEqual({ row: 1, col: 1 });
    expect(nextPosition(rows, { row: 99, col: 99 }, 'ArrowLeft')).toEqual({ row: 3, col: 2 });
    expect(nextPosition([], { row: 0, col: 0 }, 'ArrowDown')).toEqual({ row: 0, col: 0 });
  });
});
