// Punti di rottura del layout. Devono coincidere con le @media di src/styles/app.css
// (verificato da tests/state.test.js).

export const BREAKPOINTS = { tablet: 640, desktop: 1100 };

/** phone: una schermata alla volta · tablet: Feed + pannelli laterali · desktop: tre colonne. */
export function layoutFor(width) {
  if (width >= BREAKPOINTS.desktop) return 'desktop';
  if (width >= BREAKPOINTS.tablet) return 'tablet';
  return 'phone';
}

export const TABLET_QUERY = `(min-width: ${BREAKPOINTS.tablet}px) and (max-width: ${BREAKPOINTS.desktop - 1}px)`;

/** Su tablet Raccolte e Approfondimento sono pannelli laterali sopra il Feed. */
export function isSidePanel(layout, area) {
  return layout === 'tablet' && area !== 'feed';
}
