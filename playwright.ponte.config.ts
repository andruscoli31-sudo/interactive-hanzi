// Prove del ponte con le due app vere sulla stessa origine, come su GitHub Pages. Serve la build di Studio in STUDIO_DIST.
import base from './playwright.config';

if (!process.env.STUDIO_DIST)
  throw new Error('Indica in STUDIO_DIST la cartella dist di Hanzi Studio.');
export default { ...base, testDir: 'e2e-ponte', timeout: 60_000 };
