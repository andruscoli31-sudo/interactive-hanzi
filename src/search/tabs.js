// Schede di Ricerca («YouTube» e «Salvati»): tastiera secondo il modello WAI-ARIA a schede (frecce, Home, Fine).
// Logica pura, testata in tests/search.test.js.

export const SEARCH_TABS = [
  { id: 'youtube', label: 'YouTube' },
  { id: 'salvati', label: 'Salvati' },
];

/** Scheda da attivare dopo un tasto; null se il tasto non riguarda le schede. Giro continuo con le frecce. */
export function nextTab(index, key, count = SEARCH_TABS.length) {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
