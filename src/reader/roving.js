// Navigazione da tastiera nella trascrizione con un solo punto di tabulazione (roving tabindex).
// `rows[i]` = numero di elementi della riga i (timestamp + parole della cue).

export function nextPosition(rows, pos, key) {
  if (!rows.length) return pos;
  const row = Math.min(Math.max(pos.row, 0), rows.length - 1);
  const col = Math.min(Math.max(pos.col, 0), Math.max(rows[row] - 1, 0));
  const clampCol = (r, c) => Math.min(c, Math.max(rows[r] - 1, 0));
  switch (key) {
    case 'ArrowRight':
      return col < rows[row] - 1 ? { row, col: col + 1 } : { row, col };
    case 'ArrowLeft':
      return col > 0 ? { row, col: col - 1 } : { row, col };
    case 'ArrowDown':
      return row < rows.length - 1 ? { row: row + 1, col: clampCol(row + 1, col) } : { row, col };
    case 'ArrowUp':
      return row > 0 ? { row: row - 1, col: clampCol(row - 1, col) } : { row, col };
    case 'Home':
      return { row, col: 0 };
    case 'End':
      return { row, col: Math.max(rows[row] - 1, 0) };
    case 'PageDown':
      return { row: Math.min(row + 5, rows.length - 1), col: 0 };
    case 'PageUp':
      return { row: Math.max(row - 5, 0), col: 0 };
    default:
      return { row, col };
  }
}

export const NAV_KEYS = [
  'ArrowRight',
  'ArrowLeft',
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
  'PageDown',
  'PageUp',
];
