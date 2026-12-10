// Collegamento al DOM: navigazione tra le tre aree, gestione del focus, pulsante pinyin.
import { AREAS, APP_NAME, createPrefs, parseRoute, titleFor } from './state.js';
import { createReader } from './reader/reader.js';
import { createReaderPrefs } from './media/modes.js';
import { createRepo } from './library/repo.js';
import { config } from './config.js';
import { createFeedStore, addManualItem } from './feed/store.js';
import { parseSubtitles } from './media/subtitles.js';
import { createFeedApi } from './feed/api.js';
import { initFeed } from './feed/ui.js';
import {
  findContent,
  registerLocal,
  contentFromFiles,
  setYouTubeResolver,
} from './reader/catalog.js';
import { TABLET_QUERY } from './layout.js';
import { isNativeApp, openExternal } from './platform.js';
import { initLibrary } from './library/ui.js';
import { buildContext, recommend } from './recommend/score.js';
import { viewItems } from './feed/store.js';
import { createSettings, applyAppearance, CONTENT_TYPES } from './settings/settings.js';
import { createRemoteSettings, syncSettings } from './settings/remote.js';
import { createYouTubeApi } from './youtube/api.js';
import {
  createYtStore,
  contentForVideo,
  videoIdFromContentId,
  videoIdFromUrl,
  contentIdFor,
} from './youtube/content.js';
import { initYouTube } from './youtube/ui.js';
import { createOffline } from './offline/offline.js';
import { createAuth } from './auth/session.js';
import { createSyncService } from './sync/service.js';
import { initSettingsView } from './settings/ui.js';
import { loadLexicon } from './lexicon/service.js';
import { bridgeFocus, consumeBridge, bridgeEntry, renderBridge } from './bridge.js';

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

  const settings = createSettings(win.localStorage);
  const readerPrefs = createReaderPrefs(win.localStorage);
  const repo = createRepo(win.localStorage);
  const feedStore = createFeedStore(win.localStorage);
  const ytStore = createYtStore(win.localStorage);
  setYouTubeResolver((id) => {
    const vid = videoIdFromContentId(id);
    return vid ? contentForVideo(vid, ytStore) : null;
  });
  const reader = createReader({
    win,
    host: doc.getElementById('reader-host'),
    lexHost: doc.getElementById('lex-host'),
    app,
    readerPrefs,
    repo,
    onSubtitles: (content, text) => {
      if (!content.videoId) return 'Sottotitoli non supportati per questo contenuto.';
      const { cues } = parseSubtitles(text);
      if (!cues.length) return 'Il file non contiene sottotitoli leggibili (serve un SRT o VTT).';
      const r = ytStore.setSubtitles(content.videoId, text);
      if (!r.ok) return r.error;
      reader.open(contentForVideo(content.videoId, ytStore), { rate: settings.get().reading.rate });
      return '';
    },
  });
  const feed = initFeed({
    doc,
    win,
    host: doc.getElementById('feed-app'),
    store: feedStore,
    api: createFeedApi({ config, fetchFn: (...a) => win.fetch(...a) }),
    // Video YouTube nel Feed: «Apri nel lettore» (senza argomento si chiede solo se l'elemento è un video).
    onOpenVideo: (item, open = false) => {
      const vid = videoIdFromUrl(item.url);
      if (!vid) return null;
      if (open) {
        ytStore.remember(vid, { title: item.title });
        go(`leggi/${contentIdFor(vid)}`);
      }
      return vid;
    },
    recommendations: () => recommend(viewItems(feedStore), buildContext(repo, settings.get())),
  });
  feed.refresh();
  const ytApi = createYouTubeApi({
    config,
    fetchFn: (...a) => win.fetch(...a),
    isOnline: () => win.navigator.onLine !== false,
  });
  initYouTube({
    doc,
    host: doc.getElementById('youtube-app'),
    api: ytApi,
    isInFeed: (r) => feedStore.data.items.some((i) => videoIdFromUrl(i.url) === r.id),
    onOpen: (r) => {
      ytStore.remember(r.id, { title: r.title, channel: r.channel });
      go(`leggi/${contentIdFor(r.id)}`);
    },
    onAddToFeed: (r) => {
      ytStore.remember(r.id, { title: r.title, channel: r.channel });
      addManualItem(feedStore, {
        title: r.title,
        url: `https://www.youtube.com/watch?v=${r.id}`,
        canonical_url: `https://www.youtube.com/watch?v=${r.id}`,
        excerpt: r.excerpt,
        type: 'video',
        language: 'zh-Hans',
        published_at: r.published_at,
      });
      feed.renderAll();
    },
  });
  // I consigli seguono salvataggi e impostazioni.
  doc.addEventListener('ih:library-changed', () => feed.renderAll());
  const library = initLibrary({ doc, host: doc.getElementById('library-app'), repo });
  const offline = createOffline({ win, native: isNativeApp(win) });
  const offlineBadge = doc.querySelector('[data-offline]');
  const updateBtn = doc.querySelector('[data-update]');
  offline.subscribe((st) => {
    offlineBadge.hidden = st.online;
    offlineBadge.textContent = st.online ? '' : 'Offline';
    offlineBadge.title = st.online
      ? ''
      : 'Sei offline: leggi ciò che è già salvato; fonti e sincronizzazione riprendono con la rete.';
    updateBtn.hidden = !st.updateReady;
  });
  offlineBadge.hidden = offline.state().online;
  if (!offline.state().online) offlineBadge.textContent = 'Offline';
  updateBtn.addEventListener('click', () => offline.applyUpdate());
  offline.subscribe(() => {
    if (!settingsHost.hidden && !settingsHost.contains(doc.activeElement?.closest?.('input')))
      settingsView?.render();
  });
  offline.start();
  const fetchFn = (...a) => win.fetch(...a);
  const auth = createAuth({ storage: win.localStorage, config, fetchFn });
  const remote = createRemoteSettings({ config, getSession: () => auth.getSession(), fetchFn });
  let settingsView = null;
  const sync = createSyncService({
    repo,
    auth,
    config,
    storage: win.localStorage,
    fetchFn,
    doc,
    win,
    onStatus: () => {
      // Non si ridisegna mentre l'utente scrive in un campo.
      if (!settingsHost.hidden && !settingsHost.contains(doc.activeElement?.closest?.('input')))
        settingsView?.render();
    },
  });
  const feedHome = doc.getElementById('feed-home');
  const readerHost = doc.getElementById('reader-host');
  const settingsHost = doc.getElementById('settings-host');
  const feedTitle = doc.getElementById('h-feed');
  const notice = (() => {
    try {
      const n = win.sessionStorage.getItem('ih.notice');
      win.sessionStorage.removeItem('ih.notice');
      return n ?? '';
    } catch {
      return '';
    }
  })();
  settingsView = initSettingsView({
    account: { auth, sync },
    offline,
    doc,
    win,
    host: settingsHost,
    settings,
    feedStore,
    storage: win.localStorage,
    remote,
    initialStatus: notice,
    onFeedChange: () => feed.renderAll(),
    onRestored: (msg) => {
      try {
        win.sessionStorage.setItem('ih.notice', msg);
      } catch {
        /* il messaggio si perde, i dati no */
      }
      win.location.reload();
    },
  });
  let current = null;
  let currentView = null;
  let openId = null; // contenuto aperto nel lettore (resta aperto se si visitano le altre aree)

  // deferFocus: per indietro/avanti e hash digitato il browser azzera il focus dopo i nostri gestori.
  function showReader(contentId, startMs = null) {
    if (contentId === openId && reader.isOpen()) {
      if (startMs != null) reader.session?.seekMs(startMs);
      return;
    }
    openId = contentId;
    const content = findContent(contentId);
    if (content) reader.open(content, { rate: settings.get().reading.rate, startMs });
    else {
      reader.close();
      reader.message(
        'Contenuto non trovato',
        'Questo contenuto non è più disponibile: apri di nuovo il file dal Feed.',
      );
    }
  }

  function render(route, { moveFocus, deferFocus = false }) {
    const { area, contentId, view } = route;
    library.showWord(route.wordId ?? null);
    const previous = current;
    current = area;
    currentView = view;
    if (contentId) showReader(contentId, route.startMs);
    else if (area === 'feed' && openId && view !== 'settings') {
      reader.close();
      openId = null;
    } else if (view === 'settings' && openId) {
      reader.close();
      openId = null;
    }
    const reading = openId !== null;
    const inSettings = view === 'settings';
    app.dataset.view = inSettings ? 'settings' : reading ? 'reader' : 'home';
    feedHome.hidden = reading || inSettings;
    readerHost.hidden = !reading;
    settingsHost.hidden = !inSettings;
    if (inSettings) settingsHost.querySelector('[data-focus-settings]');
    feedTitle.textContent = inSettings ? 'Impostazioni' : 'Feed';
    app.dataset.area = area;
    doc.title = inSettings
      ? `Impostazioni · ${APP_NAME}`
      : reading && area === 'feed'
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
      target === 'home'
        ? '#feed'
        : target === 'feed' && openId
          ? `#leggi/${openId}`
          : `#${target.replace(/^#/, '')}`;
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
    if (
      route.area !== current ||
      route.contentId !== openId ||
      route.view !== currentView ||
      (route.wordId ?? null) !== library.wordId()
    ) {
      render(route, { moveFocus: true, deferFocus: true });
    }
  };
  win.addEventListener('popstate', onNavigate);
  win.addEventListener('hashchange', onNavigate);

  // App Android: i collegamenti esterni si aprono nel browser di sistema, non dentro l'app.
  doc.addEventListener('click', (e) => {
    const ext = e.target.closest('a[target="_blank"]');
    if (ext && isNativeApp(win) && /^https?:/i.test(ext.href)) {
      e.preventDefault();
      openExternal(win, ext.href);
    }
  });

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

  // ───────── Impostazioni: ogni valore ha un effetto reale ─────────
  let previous = settings.get();
  const applySettings = (next, persisted = true) => {
    applyAppearance(next, root, win);
    const types = next.content.types;
    feed.setVisibleTypes(types.length === CONTENT_TYPES.length ? null : types);
    if (next.reading.pinyin !== previous.reading.pinyin) {
      prefs.setPinyin(next.reading.pinyin);
      applyPinyin();
    }
    if (next.reading.transcriptSize !== previous.reading.transcriptSize) {
      readerPrefs.update({ size: next.reading.transcriptSize });
    }
    previous = next;
    if (persisted && remote.available()) remote.push(next).catch(() => {});
  };
  settings.subscribe(applySettings);
  applyAppearance(settings.get(), root, win);
  feed.setVisibleTypes(
    settings.get().content.types.length === CONTENT_TYPES.length
      ? null
      : settings.get().content.types,
  );
  syncSettings(settings, remote).catch(() => {});
  auth.onChange(() => syncSettings(settings, remote).catch(() => {}));
  sync.start();

  // Link «Reimposta password» dalla posta: il fragment porta la sessione di recupero. La togliamo dall'indirizzo
  // (non deve restare visibile né finire nella cronologia) e lasciamo a Impostazioni → Account il modulo per la nuova password.
  if (/type=recovery/.test(win.location.hash)) {
    const recoveryHash = win.location.hash;
    win.history.replaceState(null, '', win.location.pathname + win.location.search);
    auth
      .acceptRecoveryHash(recoveryHash)
      .then(() => settingsView?.render())
      .catch((e) => win.alert?.(e.message));
  }

  applyPinyin();
  // Ponte da Hanzi SRS («Approfondisci»): la parola va in primo piano nell'Approfondimento e ?q= sparisce dall'indirizzo.
  const bridged = bridgeFocus({ search: win.location.search, storage: win.localStorage });
  if (bridged) {
    consumeBridge(win.localStorage);
    win.history.replaceState(null, '', `${win.location.pathname}#approfondimento`);
    const emptyHost = doc.getElementById('lex-empty');
    renderBridge(doc, emptyHost, bridgeEntry(null, bridged));
    loadLexicon()
      .then(({ dict }) => dict && renderBridge(doc, emptyHost, bridgeEntry(dict, bridged)))
      .catch(() => {});
  }
  render(parseRoute(win.location.hash), { moveFocus: false });
}
