// Coppie primo piano / sfondo realmente usate dai componenti, con soglia WCAG 2.2 AA:
// 4.5 per il testo, 3 per componenti grafici (bordi dei controlli, indicatori, focus, icone).
// --text-muted è escluso di proposito: è ammesso solo su elementi disabilitati/decorativi (esenti).

const SURFACES = ['--bg-base', '--bg-surface', '--bg-elevated'];
const INTERACTIVE_BG = ['--bg-hover', '--bg-active'];
const SEMANTIC = ['--color-audio', '--color-music', '--color-insight', '--color-warning'];

export function buildPairs() {
  const pairs = [];
  const add = (fg, bg, min, use) => pairs.push({ fg, bg, min, use });

  for (const bg of [...SURFACES, ...INTERACTIVE_BG]) {
    add('--text-primary', bg, 4.5, 'testo principale');
    add('--text-secondary', bg, 4.5, 'testo secondario, placeholder, timestamp');
  }
  for (const bg of ['--color-accent', '--color-accent-hover', '--color-accent-active']) {
    add('--color-on-accent', bg, 4.5, 'pulsante primario / filtro attivo (normal, hover, active)');
  }
  for (const bg of [...SURFACES, ...INTERACTIVE_BG]) {
    add('--color-accent-ink', bg, 4.5, 'accento come testo');
  }
  for (const fg of SEMANTIC) {
    for (const bg of [...SURFACES, '--bg-hover']) add(fg, bg, 4.5, 'etichetta semantica');
  }
  for (const bg of SURFACES) {
    add('--border-strong', bg, 3, 'confine dei controlli (WCAG 1.4.11)');
    add('--color-focus', bg, 3, 'anello di focus');
    add('--color-accent-ink', bg, 3, 'bordo/indicatore di selezione');
  }
  add('--border-strong', '--bg-hover', 3, 'confine controllo in hover');
  // Segnaposto delle miniature del Feed: icona (--bg-base) sul colore semantico della tipologia; icona neutra sul fondo neutro.
  for (const bg of SEMANTIC) add('--bg-base', bg, 3, 'icona sul segnaposto della miniatura');
  add('--text-secondary', '--bg-active', 4.5, 'icona sul segnaposto neutro (testo, altro)');
  return pairs;
}
