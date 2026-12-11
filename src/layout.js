// Punti di rottura del layout. Devono coincidere con le @media di src/styles/app.css
// (verificato da tests/state.test.js).

export const BREAKPOINTS = { tablet: 640, desktop: 1100 };

/** phone: < 640 · tablet: 640–1099 (anche verticale) · desktop: ≥ 1100 (tablet orizzontale e desktop). */
export function layoutFor(width) {
  if (width >= BREAKPOINTS.desktop) return 'desktop';
  if (width >= BREAKPOINTS.tablet) return 'tablet';
  return 'phone';
}

export const DESKTOP_QUERY = `(min-width: ${BREAKPOINTS.desktop}px)`;

/** Il rail a sinistra compare solo da 1100 px; sotto c'è la barra in basso (telefono e tablet verticale). */
export const navStyleFor = (width) => (layoutFor(width) === 'desktop' ? 'rail' : 'bar');

/** Dal tablet in orizzontale la trascrizione sta a destra del player; sotto sta sotto il player. */
export const transcriptSideFor = (width) => (layoutFor(width) === 'desktop' ? 'right' : 'below');
