// Collegamento al DOM: navigazione tra le tre aree, gestione del focus, pulsante pinyin.
import { AREAS, createPrefs, parseRoute, titleFor } from './state.js';
import { createReader } from './reader/reader.js';
import { createReaderPrefs } from './media/modes.js';
import { createRepo } from './library/repo.js';
import { config } from './config.js';
import { createFeedStore } from './feed/store.js';
import { createFeedApi } from './feed/api.js';
import { initFeed } from './feed/ui.js';
import { findContent, registerLocal, contentFromFiles } from './reader/catalog.js';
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

  const reader = createReader({
    win,
    host: doc.getElementById('reader-host'),
    lexHost: doc.getElementById('lex-host'),
    app,
    readerPrefs: createReaderPrefs(win.localStorage),
    repo: createRepo(win.localStorage),
  });
  const feed = initFeed({
    doc,
    win,
    host: doc.getElementById('feed-app'),
    store: createFeedStore(win.localStorage),
    api: createFeedApi({ config, fetchFn: (...a) => win.fetch(...a) }),
  });
  feed.refresh();
  const feedHome = doc.getElementById('feed-home');
  const readerHost = doc.getElementById('reader-host');
  let current = null;
  let openId = null; // contenuto aperto nel lettore (resta aperto se si visitano le altre aree)

  // deferFocus: per indietro/avanti e hash digitato il browser azzera il focus dopo i nostri gestori.
  function showReader(contentId) {
    if (contentId === openId && reader.isOpen()) return;
    openId = contentId;
    const content = findContent(contentId);
    if (content) reader.open(content);
    else {
      reader.close();
      reader.message(
        'Contenuto non trovato',
        'Questo contenuto non è più disponibile: apri di nuovo il file dal Feed.',
      );
    }
  }

  function render(route, { moveFocus, deferFocus = false }) {
    const { area, contentId } = route;
    const previous = current;
    current = area;
    if (contentId) showReader(contentId);
    else if (area === 'feed' && openId) {
      reader.close();
      openId = null;
    }
    const reading = openId !== null;
    app.dataset.view = reading ? 'reader' : 'home';
    feedHome.hidden = reading;
    readerHost.hidden = !reading;
    app.dataset.area = area;
    doc.title =
      reading && area === 'feed'
        ? `${findContent(openId)?.title ?? 'Lettore'} · Interactive Hanzi`
        : titleFor(area);
    for (const link of navLinks) {
      if (link.dataset.nav === area) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    // Il lettore sposta da sé il focus sul titolo quando ha caricato il contenuto.
    if (moveFocus && !(contentId && area === 'feed')) {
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
  // 'home' = torna all'elenco (chiude il lettore); 'feed' = torna al Feed, e al lettore se è aperto.
  function go(target) {
    const hash =
      target === 'home' ? '#feed' : target === 'feed' && openId ? `#leggi/${openId}` : `#${target}`;
    if (win.location.hash !== hash) win.history.pushState(null, '', hash);
    render(parseRoute(hash), { moveFocus: true });
  }

  function applyPinyin() {
    const on = prefs.getPinyin();
    root.dataset.pinyin = on ? 'on' : 'off';
    pinyinBtn.setAttribute('aria-pressed', String(on));
  }

  // Indietro/avanti del browser o indirizzo modificato a mano.
  const onNavigate = () => {
    const route = parseRoute(win.location.hash);
    if (route.area !== current || route.contentId !== openId) {
      render(route, { moveFocus: true, deferFocus: true });
    }
  };
  win.addEventListener('popstate', onNavigate);
  win.addEventListener('hashchange', onNavigate);

  doc.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-go]');
    if (link) {
      e.preventDefault();
      // Il pannello Approfondimento aperto sul lettore si chiude senza lasciare il lettore.
      if (link.closest('[data-panel="approfondimento"]') && app.dataset.lex === 'open') {
        reader.closeLex(true);
        return;
      }
      go(link.dataset.go);
    }
    if (e.target.closest('[data-scrim]')) go('feed');
  });

  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && app.dataset.lex === 'open' && current === 'feed') {
      reader.closeLex(true);
    } else if (e.key === 'Escape' && isSide() && current !== 'feed') go('feed');
  });

  pinyinBtn.addEventListener('click', () => {
    prefs.togglePinyin();
    applyPinyin();
  });
  // Un'altra scheda dell'app ha cambiato la preferenza.
  win.addEventListener('storage', applyPinyin);

  // Aprire un file dal dispositivo: media + sottotitoli SRT/VTT scelti dall'utente (nessuna trascrizione automatica).
  const importBtn = doc.getElementById('import-btn');
  const importFile = doc.getElementById('import-file');
  const importMsg = doc.getElementById('import-msg');
  importBtn.addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async () => {
    importMsg.textContent = '';
    if (!importFile.files.length) return;
    const { content, error } = await contentFromFiles(importFile.files);
    importFile.value = '';
    if (error) {
      importMsg.textContent = error;
      return;
    }
    registerLocal(content);
    go(`leggi/${content.id}`);
  });

  applyPinyin();
  render(parseRoute(win.location.hash), { moveFocus: false });
}
