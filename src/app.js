// Collegamento al DOM: navigazione tra le tre aree, gestione del focus, pulsante pinyin.
import { AREAS, createPrefs, resolveArea, titleFor } from './state.js';
import { TABLET_QUERY } from './layout.js';

export function initApp(win = window) {
  const doc = win.document;
  const root = doc.documentElement;
  const app = doc.querySelector('.app');
  const prefs = createPrefs(win.localStorage);
  const pinyinBtn = doc.getElementById('pinyin-toggle');
  const navLinks = [...doc.querySelectorAll('[data-nav]')];
  const panels = Object.fromEntries(
    AREAS.map((a) => [a, doc.querySelector(`[data-panel="${a}"]`)]),
  );
  const isSide = () => win.matchMedia(TABLET_QUERY).matches;

  let current = null;

  // deferFocus: per indietro/avanti e hash digitato il browser azzera il focus dopo i nostri gestori.
  function render(area, { moveFocus, deferFocus = false }) {
    const previous = current;
    current = area;
    app.dataset.area = area;
    doc.title = titleFor(area);
    for (const link of navLinks) {
      if (link.dataset.nav === area) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (moveFocus) {
      // Chiusura di un pannello laterale: il focus torna al comando che lo aveva aperto.
      const closing = previous && previous !== 'feed' && area === 'feed' && isSide();
      const target = closing
        ? navLinks.find((l) => l.dataset.nav === previous)
        : panels[area].querySelector('[data-focus]');
      const focus = () => target?.focus({ preventScroll: true });
      if (deferFocus) win.setTimeout(focus, 0);
      else focus();
    }
  }

  // Navigazione da comando (voce, link, velo, Escape): aggiorna subito indirizzo e stato.
  // pushState e non location.hash: la navigazione verso il frammento sposterebbe o azzererebbe il focus.
  function go(area) {
    const hash = `#${area}`;
    if (win.location.hash !== hash) win.history.pushState(null, '', hash);
    render(area, { moveFocus: true });
  }

  function applyPinyin() {
    const on = prefs.getPinyin();
    root.dataset.pinyin = on ? 'on' : 'off';
    pinyinBtn.setAttribute('aria-pressed', String(on));
  }

  // Indietro/avanti del browser o indirizzo modificato a mano.
  const onNavigate = () => {
    const area = resolveArea(win.location.hash);
    if (area !== current) render(area, { moveFocus: true, deferFocus: true });
  };
  win.addEventListener('popstate', onNavigate);
  win.addEventListener('hashchange', onNavigate);

  doc.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-go]');
    if (link) {
      e.preventDefault();
      go(link.dataset.go);
    }
    if (e.target.closest('[data-scrim]')) go('feed');
  });

  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isSide() && current !== 'feed') go('feed');
  });

  pinyinBtn.addEventListener('click', () => {
    prefs.togglePinyin();
    applyPinyin();
  });
  // Un'altra scheda dell'app ha cambiato la preferenza.
  win.addEventListener('storage', applyPinyin);

  applyPinyin();
  render(resolveArea(win.location.hash), { moveFocus: false });
}
