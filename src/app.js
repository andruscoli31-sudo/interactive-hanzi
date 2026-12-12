// Collegamento al DOM: navigazione tra le quattro viste (Feed, Raccolte, Ricerca, Impostazioni), focus, pulsante pinyin.
import { AREAS, createPrefs, parseRoute, titleFor } from './state.js';
import { createReader } from './reader/reader.js';
import { createReaderPrefs } from './media/modes.js';
import { createRepo } from './library/repo.js';
import { config } from './config.js';
import { createFeedStore, addManualItem } from './feed/store.js';
import { createOpenedStore } from './feed/opened.js';
import { parseSubtitles } from './media/subtitles.js';
import { createFeedApi } from './feed/api.js';
import { initFeed } from './feed/ui.js';
import { renderDetail } from './feed/detail.js';
import { createThumbLoader, knownThumb, youtubeThumb } from './feed/thumbs.js';
import {
  contentInfoOf,
  foldersForSheet,
  foldersHolding,
  pinToFolder,
  createFolderWithPin,
} from './library/pins.js';
import { pathOf } from './library/collections.js';
import { savedContents, routeForContent } from './search/saved.js';
import {
  findContent,
  registerLocal,
  contentFromFiles,
  setYouTubeResolver,
} from './reader/catalog.js';
import { initSearch } from './search/ui.js';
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
  try {
    win.history.scrollRestoration = 'manual'; // lo scorrimento di ogni vista lo gestisce l'app (render)
  } catch {
    /* non supportato: nessun danno */
  }
  const pinyinBtn = doc.getElementById('pinyin-toggle');
  const navLinks = [...doc.querySelectorAll('[data-nav]')];
  const panels = Object.fromEntries(
    AREAS.map((a) => [a, doc.querySelector(`[data-panel="${a}"]`)]),
  );

  const settings = createSettings(win.localStorage);
  const readerPrefs = createReaderPrefs(win.localStorage);
  const repo = createRepo(win.localStorage);
  const feedStore = createFeedStore(win.localStorage);
  const openedStore = createOpenedStore(win.localStorage);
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
  const feedApi = createFeedApi({ config, fetchFn: (...a) => win.fetch(...a) });
  const thumbLoader = createThumbLoader({ api: feedApi, storage: win.localStorage });
  // Pin (Feed → cartella): un collegamento tra `contents` e `collections` (src/library/pins.js). Ogni modifica lancia
  // `ih:library-changed`: Raccolte si ridisegna e la sincronizzazione esistente parte come per ogni altro salvataggio.
  const libraryChanged = () => doc.dispatchEvent(new CustomEvent('ih:library-changed'));
  const pins = {
    folders: (card) => foldersForSheet(repo, contentInfoOf(card)),
    countFor: (card) => foldersHolding(repo, contentInfoOf(card)).length,
    pin(card, folderId) {
      const r = pinToFolder(repo, folderId, contentInfoOf(card));
      libraryChanged();
      return { status: r.status, path: pathOf(repo, folderId).join(' › ') };
    },
    create(card, name) {
      const r = createFolderWithPin(repo, name, contentInfoOf(card));
      libraryChanged();
      return { path: r.folder.name };
    },
  };
  // Copertina e collegamento di apertura di un contenuto fissato (le immagini stanno nelle card del Feed, non nella libreria).
  const feedItemFor = (ct) =>
    feedStore.data.items.find((i) => ct.url && (i.canonical_url === ct.url || i.url === ct.url)) ??
    null;
  const imageOf = (ct) => {
    const vid = /^yt-(.+)$/.exec(ct.source_key ?? '')?.[1] ?? videoIdFromUrl(ct.url);
    if (vid) return youtubeThumb(vid);
    const item = feedItemFor(ct);
    return (item && knownThumb(item)) || (ct.url && thumbLoader.peek(ct.url)) || null;
  };
  const openHrefOf = (ct) => {
    const vid = /^yt-(.+)$/.exec(ct.source_key ?? '')?.[1] ?? videoIdFromUrl(ct.url);
    if (vid) return `#leggi/${contentIdFor(vid)}`;
    const item = feedItemFor(ct);
    return item ? `#contenuto/${item.id}` : routeForContent(ct);
  };
  const feed = initFeed({
    pins,
    doc,
    win,
    host: doc.getElementById('feed-app'),
    store: feedStore,
    api: feedApi,
    thumbs: thumbLoader,
    // Rotazione: ciò che si apre esce dal Feed e va in «Recenti» per il periodo di raffreddamento delle Impostazioni.
    opened: openedStore,
    getCooldownDays: () => settings.get().content.cooldownDays,
    // Le card si aprono DENTRO l'app: i video YouTube nel lettore (il titolo si ricorda per l'intestazione), il resto nel dettaglio.
    getSaved: () => savedContents(repo),
    beforeOpen: (card) => {
      const vid = videoIdFromUrl(card.url);
      if (vid) ytStore.remember(vid, { title: card.title });
    },
    recommendations: () => recommend(viewItems(feedStore), buildContext(repo, settings.get())),
  });
  feed.refresh();
  const ytApi = createYouTubeApi({
    config,
    fetchFn: (...a) => win.fetch(...a),
    isOnline: () => win.navigator.onLine !== false,
  });
  const mountYouTube = (host) =>
    initYouTube({
      doc,
      host,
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
  const library = initLibrary({
    imageOf,
    openHrefOf,
    doc,
    host: doc.getElementById('library-app'),
    repo,
    sync: {
      status: () => sync.status(),
      run: () => sync.run(),
      isSynced: (t, r) => sync.isSynced(t, r),
    },
  });
  initSearch({ doc, host: doc.getElementById('search-app'), repo, mountYouTube });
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
    if (
      app.dataset.area === 'impostazioni' &&
      !settingsHost.contains(doc.activeElement?.closest?.('input'))
    )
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
      if (
        app.dataset.area === 'impostazioni' &&
        !settingsHost.contains(doc.activeElement?.closest?.('input'))
      )
        settingsView?.render();
      // Le bozze cambiano stato («da sincronizzare» → «sincronizzata») a giro finito, senza interrompere chi scrive.
      if (
        app.dataset.area === 'raccolte' &&
        true &&
        !doc.getElementById('library-app').contains(doc.activeElement?.closest?.('input, textarea'))
      )
        library.render();
    },
  });
  const feedHome = doc.getElementById('feed-home');
  const detailHost = doc.getElementById('detail-host');
  const detailLive = doc.createElement('p');
  detailLive.className = 'visually-hidden';
  detailLive.setAttribute('role', 'status');
  detailHost.after(detailLive);
  let detailView = null;
  const readerHost = doc.getElementById('reader-host');
  const settingsHost = doc.getElementById('settings-host');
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
  let currentDetail = null; // card del Feed aperta nel dettaglio
  let openId = null; // contenuto aperto nel lettore (resta aperto se si visitano le altre viste)

  // Scorrimento per vista: si salva uscendo e si ripristina rientrando (Feed compreso, anche dal lettore).
  const scroll = new Map();
  const scroller = () =>
    win.matchMedia('(min-width: 1100px)').matches ? panels[current] : win.document.scrollingElement;
  const scrollKey = (area, state) => `${area}${state === 'home' ? '' : `/${state}`}`;
  let shownKey = null;
  const saveScroll = () => {
    if (shownKey && current) scroll.set(shownKey, scroller()?.scrollTop ?? 0);
  };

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
    const { area, contentId, view, detailId } = route;
    saveScroll();
    library.showWord(route.wordId ?? null);
    const prevOpen = openId;
    const prevDetail = currentDetail;
    current = area;
    currentDetail = detailId ?? null;
    if (contentId) showReader(contentId, route.startMs);
    else if (area === 'feed' && openId) {
      reader.close();
      openId = null;
    }
    const reading = openId !== null;
    const detail = !reading && view === 'detail' && area === 'feed';
    const state = reading ? 'reader' : detail ? 'detail' : 'home';
    // «Visto» e «ultima apertura»: si segnano all'ingresso in un contenuto (non a ogni ridisegno); tornando all'elenco
    // del Feed i contenuti aperti sono già usciti dal Feed ed entrati in «Recenti».
    if (contentId && contentId !== prevOpen) feed.noteOpened({ contentId });
    if (detailId && detailId !== prevDetail) feed.noteOpened({ detailId });
    if (area === 'feed' && state === 'home') feed.syncOpened();
    app.dataset.view = state;
    feedHome.hidden = state !== 'home';
    readerHost.hidden = !reading;
    detailHost.hidden = !detail;
    let detailTitle = null;
    detailView?.destroy(); // chiude il pannello della parola e toglie gli ascoltatori del testo
    detailView = null;
    if (detail) {
      const card = feed.cardById(detailId);
      detailView = renderDetail({
        doc,
        host: detailHost,
        card,
        titlePinyin: feed.titlePinyin,
        onDraft: ({ text, announce }) =>
          doc.dispatchEvent(
            new CustomEvent('ih:add-draft', { detail: { kind: 'note', text, announce } }),
          ),
        // Testo selezionabile dell'articolo: stessa funzione `feed` (mode=article), pannello della parola e bozze del lettore.
        article: {
          win,
          api: feedApi,
          storage: win.localStorage,
          repo,
          app,
          lexHost: doc.getElementById('lex-host'),
          say: (m) => (detailLive.textContent = m),
        },
      });
      detailTitle = detailView.title;
    }
    app.dataset.area = area;
    doc.title =
      reading && area === 'feed'
        ? `${findContent(openId)?.title ?? 'Lettore'} · Interactive Hanzi`
        : detail
          ? `${detailTitle} · Interactive Hanzi`
          : titleFor(area);
    for (const link of navLinks) {
      if (link.dataset.nav === area) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    // Il lettore sposta da sé il focus sul titolo quando ha caricato il contenuto.
    if (moveFocus && !(contentId && area === 'feed')) {
      const target = (detail ? detailHost : panels[area]).querySelector('[data-focus]');
      const focus = () => target?.focus({ preventScroll: true });
      if (deferFocus) win.setTimeout(focus, 0);
      else focus();
    }
    shownKey = scrollKey(area, state);
    const y = scroll.get(shownKey) ?? 0;
    const el = scroller();
    if (el) el.scrollTop = y;
  }

  // Navigazione da comando (voce, link): aggiorna subito indirizzo e stato.
  // pushState e non location.hash: la navigazione verso il frammento sposterebbe o azzererebbe il focus.
  // 'home' = torna all'elenco del Feed (chiude il lettore). 'feed' dalla barra: se si è già nel Feed torna all'elenco,
  // da un'altra vista riporta al lettore se è aperto.
  function go(target) {
    const hash =
      target === 'home'
        ? '#feed'
        : target === 'feed' && openId && current !== 'feed'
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
      (route.detailId ?? null) !== currentDetail ||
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
      go(link.dataset.go);
    }
  });

  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && app.dataset.lex === 'open' && current === 'feed') {
      reader.closeLex(true);
    }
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
  // Ponte da Hanzi SRS («Approfondisci»): la parola va in primo piano in Ricerca (scheda con pinyin e significati) e ?q= sparisce dall'indirizzo.
  const bridged = bridgeFocus({ search: win.location.search, storage: win.localStorage });
  if (bridged) {
    consumeBridge(win.localStorage);
    win.history.replaceState(null, '', `${win.location.pathname}#ricerca`);
    const emptyHost = doc.getElementById('bridge-host');
    renderBridge(doc, emptyHost, bridgeEntry(null, bridged));
    loadLexicon()
      .then(({ dict }) => dict && renderBridge(doc, emptyHost, bridgeEntry(dict, bridged)))
      .catch(() => {});
  }
  render(parseRoute(win.location.hash), { moveFocus: false });
}
