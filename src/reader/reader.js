// Vista del lettore: trascrizione sincronizzata, comandi, modalità di lettura, pannello lessicale.
// Il DOM si costruisce qui; la logica (sincronizzazione, ripetizione, salvataggio) sta nei moduli puri.
import { parseSubtitles, formatTime } from '../media/subtitles.js';
import { cueStates } from '../media/sync.js';
import {
  MODES,
  MODE_LABELS,
  MODE_HINTS,
  LAYERS,
  LAYER_LABELS,
  PLACEMENTS,
  PLACEMENT_LABELS,
  SIZES,
  SIZE_LABELS,
  layersFor,
  setCustomLayer,
} from '../media/modes.js';
import {
  HtmlMediaAdapter,
  createYouTubeAdapter,
  createExternalAdapter,
  externalLinkAt,
} from '../media/adapters.js';
import { createSession } from './session.js';
import { openExternal } from '../platform.js';
import { nextPosition, NAV_KEYS } from './roving.js';
import { loadLexicon } from '../lexicon/service.js';
import { createLexPanel } from './lexpanel.js';

const ICONS = 'src/design/icons.svg';
const icon = (name, cls = 'icon') =>
  `<svg class="${cls}" aria-hidden="true"><use href="${ICONS}#${name}"/></svg>`;

const DESKTOP_QUERY = '(min-width: 1100px)';

export function createReader({ win, host, lexHost, app, readerPrefs, repo, onSubtitles = null }) {
  const doc = win.document;
  let current = null; // { destroy() }

  const mk = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const reducedMotion = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches;

  async function loadCues(content) {
    let text = content.subtitlesText;
    if (text == null && content.subtitlesUrl) {
      const res = await win.fetch(content.subtitlesUrl);
      if (!res.ok) throw new Error('Impossibile leggere i sottotitoli');
      text = await res.text();
    }
    if (text == null) return { cues: [], warnings: [], format: null };
    return parseSubtitles(text);
  }

  function showMessage(title, body) {
    host.replaceChildren();
    const box = mk('div', 'empty-state');
    box.append(mk('h3', null, title), mk('p', null, body));
    const back = mk('a', 'btn btn-secondary', 'Torna al Feed');
    back.href = '#feed';
    back.dataset.go = 'feed';
    box.append(back);
    host.append(box);
  }

  async function open(content, opts = {}) {
    close();
    const loading = mk(
      'p',
      'gloss',
      'Carico il segmentatore e il dizionario: la prima volta può volerci qualche secondo…',
    );
    loading.setAttribute('role', 'status');
    host.replaceChildren(loading);
    let parsed;
    try {
      parsed = await loadCues(content);
    } catch (e) {
      showMessage('Non riesco ad aprire il contenuto', e.message);
      return;
    }
    const { cues, warnings } = parsed;
    const lexicon = await loadLexicon();
    host.replaceChildren();

    const prefs = () => readerPrefs.get();
    const root = mk('div', 'reader');
    root.dataset.testid = 'reader';

    // ───────── Intestazione ─────────
    const head = mk('div', 'reader-head');
    const back = mk('a', 'btn btn-secondary');
    back.href = '#feed';
    back.dataset.go = 'home';
    back.innerHTML = `${icon('back', 'icon icon--sm')}<span>Feed</span>`;
    const titles = mk('div', 'reader-titles');
    const h = mk('h3', 'title', content.title);
    h.tabIndex = -1;
    h.dataset.focus = '';
    titles.append(h, mk('p', 'timestamp', content.source ?? ''));
    head.append(back, titles);

    // ───────── Palco e comandi ─────────
    const media = mk('div', 'reader-media');
    const stage = mk('div', 'reader-stage');
    stage.dataset.kind = content.type === 'video' ? 'video' : 'audio';
    media.append(stage);

    const controls = mk('div', 'player');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Comandi di riproduzione');
    controls.innerHTML = `
      <div class="player-bar">
        <span class="timestamp" data-time>0:00</span>
        <input type="range" min="0" max="0" step="100" value="0" data-seek aria-label="Posizione di riproduzione" aria-valuetext="0:00" />
        <span class="timestamp" data-duration>0:00</span>
      </div>
      <div class="player-controls">
        <button class="ctrl" type="button" data-prev aria-label="Frase precedente">${icon('back')}</button>
        <button class="ctrl ctrl--play" type="button" data-play aria-label="Riproduci">${icon('play')}</button>
        <button class="ctrl ctrl--next" type="button" data-next aria-label="Frase successiva">${icon('back')}</button>
      </div>
      <div class="player-controls">
        <button class="ctrl" type="button" data-loop aria-pressed="false" aria-label="Ripeti frase">${icon('repeat')}<span>Frase</span></button>
        <button class="ctrl" type="button" data-segment aria-pressed="false" aria-label="Ripeti segmento A–B: segna l'inizio">${icon('repeat')}<span>A–B</span></button>
        <button class="ctrl" type="button" data-rate aria-label="Velocità 1×, cambia">${icon('speed')}<span data-rate-text>1×</span></button>
      </div>
      <p class="timestamp" data-segment-status role="status"></p>`;
    media.append(controls);

    // ───────── Trascrizione ─────────
    const text = mk('section', 'reader-text');
    text.setAttribute('aria-label', 'Trascrizione');

    const bar = mk('div', 'reader-toolbar');
    const modeGroup = mk('div', 'reader-modes');
    modeGroup.setAttribute('role', 'group');
    modeGroup.setAttribute('aria-label', 'Modalità di lettura');
    const modeBtns = {};
    for (const m of MODES) {
      const b = mk('button', 'pill', MODE_LABELS[m]);
      b.type = 'button';
      b.dataset.mode = m;
      b.addEventListener('click', () => {
        readerPrefs.update({ mode: m });
        applyPrefs();
      });
      modeBtns[m] = b;
      modeGroup.append(b);
    }
    const modeHint = mk('p', 'gloss reader-hint');
    modeHint.dataset.modeHint = '';

    const customBox = mk('fieldset', 'reader-custom');
    customBox.append(mk('legend', 'timestamp', 'Livelli visibili'));
    const layerInputs = {};
    for (const l of LAYERS) {
      const label = mk('label', 'reader-check');
      const input = doc.createElement('input');
      input.type = 'checkbox';
      input.dataset.layer = l;
      input.addEventListener('change', () => {
        const p = prefs();
        readerPrefs.update({ custom: setCustomLayer(p.custom, l, input.checked) });
        applyPrefs();
      });
      layerInputs[l] = input;
      label.append(input, mk('span', null, LAYER_LABELS[l]));
      customBox.append(label);
    }

    const options = mk('details', 'reader-options');
    options.append(mk('summary', null, 'Opzioni di lettura'));
    const optBody = mk('div', 'reader-options-body');
    const groupOf = (label, values, labels, key) => {
      const g = mk('div', 'reader-modes');
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', label);
      const btns = {};
      for (const v of values) {
        const b = mk('button', 'pill', labels[v]);
        b.type = 'button';
        b.dataset[key] = v;
        b.addEventListener('click', () => {
          readerPrefs.update({ [key === 'placement' ? 'placement' : 'size']: v });
          applyPrefs();
        });
        btns[v] = b;
        g.append(b);
      }
      return { g, btns };
    };
    const placement = groupOf('Posizione del pinyin', PLACEMENTS, PLACEMENT_LABELS, 'placement');
    const size = groupOf('Dimensione del testo', SIZES, SIZE_LABELS, 'size');
    optBody.append(
      mk('p', 'timestamp', 'Pinyin'),
      placement.g,
      mk('p', 'timestamp', 'Dimensione del testo'),
      size.g,
    );
    options.append(optBody);

    bar.append(modeGroup, modeHint, customBox, options);

    const list = mk('ol', 'transcript');
    list.setAttribute('aria-label', 'Frasi della trascrizione');
    const follow = mk('button', 'btn btn-secondary reader-follow', 'Torna alla frase attuale');
    follow.type = 'button';
    follow.hidden = true;
    const keys = mk(
      'p',
      'timestamp reader-keys',
      'Tastiera: frecce per spostarti tra orari e parole, Invio per aprire una parola, Esc per chiudere il pannello.',
    );
    const live = mk('p', 'visually-hidden');
    live.setAttribute('role', 'status');

    if (warnings.length) {
      text.append(
        mk('p', 'gloss', `Ho ignorato ${warnings.length} righe non valide nei sottotitoli.`),
      );
    }
    if (!lexicon.dict || lexicon.engine !== 'jieba') {
      const missing = [!lexicon.dict && 'il dizionario', lexicon.engine !== 'jieba' && 'jieba']
        .filter(Boolean)
        .join(' e ');
      text.append(
        mk(
          'p',
          'gloss',
          `Non sono riuscito a caricare ${missing}: le parole e le letture possono essere meno precise e i significati mancano.`,
        ),
      );
    }
    text.append(bar, follow, list, keys);
    root.append(head, media, text, live);
    host.append(root);

    const announce = (msg) => {
      live.textContent = '';
      win.setTimeout(() => (live.textContent = msg), 30);
    };

    // ───────── Adattatore di riproduzione ─────────
    let adapter;
    let objectUrl = null;
    const external = (reason) => {
      const url = externalLinkAt(content, 0);
      adapter = createExternalAdapter(url);
      stage.replaceChildren();
      const card = mk('div', 'reader-external');
      card.dataset.testid = 'external-card';
      const ic = mk('span');
      ic.innerHTML = icon('link');
      card.append(ic);
      card.append(
        mk(
          'p',
          'gloss',
          reason === 'api'
            ? 'Non riesco a caricare il lettore del sito. Puoi aprire il contenuto sul sito originale: la trascrizione resta qui.'
            : 'Questo contenuto non può essere riprodotto qui. Aprilo sul sito originale: la trascrizione e le parole restano qui.',
        ),
      );
      if (url) {
        const a = mk('a', 'btn btn-primary', 'Apri sul sito originale');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        card.append(a);
      }
      stage.append(card);
      controls.hidden = true;
    };

    const mediaUrl = content.mediaUrl;
    if (content.provider === 'external' || (!mediaUrl && content.provider !== 'youtube')) {
      external('embed');
    } else if (content.provider === 'youtube') {
      const slot = mk('div', 'reader-yt');
      stage.append(slot);
      try {
        adapter = await createYouTubeAdapter({
          container: slot,
          videoId: content.videoId,
          origin: win.location.origin,
        });
      } catch (e) {
        external(e?.reason === 'no-embed' ? 'embed' : 'api');
      }
    } else {
      const tag = content.type === 'video' ? 'video' : 'audio';
      const m = doc.createElement(tag);
      m.preload = 'metadata';
      m.playsInline = true;
      m.src = mediaUrl;
      m.setAttribute('aria-label', content.title);
      m.dataset.testid = 'media';
      if (tag === 'audio') {
        stage.append(mk('span')); // segnaposto grafico
        stage.firstChild.innerHTML = icon(
          content.type === 'video' ? 'video' : 'music',
          'icon icon--stage',
        );
      }
      stage.append(m);
      adapter = new HtmlMediaAdapter(m);
      if (content.objectUrl) objectUrl = content.objectUrl;
    }

    const session = createSession({ adapter, cues });
    // Impostazioni di lettura (velocità iniziale) e riapertura al punto salvato.
    if (adapter.canControl !== false) {
      if (opts.rate && opts.rate !== 1) session.setRate(opts.rate);
      if (opts.startMs != null) session.seekMs(opts.startMs);
    }

    // ───────── Trascrizione: costruzione ─────────
    const rows = []; // elementi navigabili per riga: [timestamp, ...parole]
    const cueEls = [];
    const wordMeta = new Map();
    cues.forEach((cue, i) => {
      const li = mk('li', 'cue');
      li.dataset.i = String(i);
      const t = mk('button', 'cue-time timestamp');
      t.type = 'button';
      t.innerHTML = `<span class="cue-mark" aria-hidden="true"></span><span>${formatTime(cue.start)}</span>`;
      const body = mk('div', 'cue-body');
      const zhLine = mk('p', 'cue-zh hanzi');
      zhLine.lang = 'zh-Hans';
      const els = [t];
      for (const seg of lexicon.annotate(cue.text)) {
        if (!seg.isWord) {
          zhLine.append(doc.createTextNode(seg.text));
          continue;
        }
        const w = mk('button', 'word');
        w.type = 'button';
        w.append(mk('span', 'word-py pinyin', seg.pinyin), mk('span', 'word-zh', seg.text));
        wordMeta.set(w, { text: seg.text, syllables: seg.syllables, pinyin: seg.pinyin, cue });
        zhLine.append(w);
        els.push(w);
      }
      body.append(zhLine);
      if (cue.translation) body.append(mk('p', 'cue-tr gloss', cue.translation));
      li.append(t, body);
      list.append(li);
      rows.push(els);
      cueEls.push(li);
    });
    if (!cues.length) {
      const empty = mk(
        'li',
        'gloss',
        'Nessuna frase: importa un file SRT o VTT per vedere la trascrizione.',
      );
      if (onSubtitles) {
        // Contenuti senza sottotitoli (es. YouTube): l'utente porta un file SRT/VTT e il lettore si riapre con la trascrizione.
        const btn = mk('button', 'btn btn-secondary', 'Aggiungi sottotitoli (SRT o VTT)');
        btn.type = 'button';
        const input = doc.createElement('input');
        input.type = 'file';
        input.accept = '.srt,.vtt,text/vtt,application/x-subrip';
        input.hidden = true;
        input.dataset.testid = 'subtitles-input';
        btn.addEventListener('click', () => input.click());
        input.addEventListener('change', async () => {
          const f = input.files?.[0];
          if (!f) return;
          const err = await onSubtitles(content, await f.text());
          if (err) empty.append(mk('span', 'feed-error', ` ${err}`));
        });
        empty.append(doc.createElement('br'), btn, input);
      }
      list.append(empty);
    }

    // Navigazione da tastiera: un solo punto di tabulazione, frecce dentro la trascrizione.
    let pos = { row: 0, col: 0 };
    const applyRoving = () => {
      rows.forEach((r, ri) =>
        r.forEach((e, ci) => (e.tabIndex = ri === pos.row && ci === pos.col ? 0 : -1)),
      );
    };
    applyRoving();
    list.addEventListener('focusin', (e) => {
      rows.forEach((r, ri) => {
        const ci = r.indexOf(e.target);
        if (ci >= 0) pos = { row: ri, col: ci };
      });
      applyRoving();
    });
    list.addEventListener('keydown', (e) => {
      if (!NAV_KEYS.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      pos = nextPosition(
        rows.map((r) => r.length),
        pos,
        e.key,
      );
      applyRoving();
      rows[pos.row][pos.col].focus();
    });

    // ───────── Pannello lessicale ─────────
    const isDesktop = () => win.matchMedia(DESKTOP_QUERY).matches;
    let selectedBtn = null;
    const seekTo = (ms) => {
      if (adapter.canControl === false) {
        const url = externalLinkAt(content, ms);
        if (url) openExternal(win, url);
      } else session.seekMs(ms);
    };
    const lex = createLexPanel(lexHost, {
      repo,
      content,
      seekTo,
      say: announce,
      cues,
      getDict: () => lexicon.dict,
    });
    function closeLex(restoreFocus) {
      app.dataset.lex = 'closed';
      lex.clear();
      const b = selectedBtn;
      selectedBtn?.removeAttribute('aria-pressed');
      selectedBtn = null;
      if (restoreFocus && b?.isConnected) b.focus({ preventScroll: true });
    }
    function selectWord(btn) {
      const sel = wordMeta.get(btn);
      selectedBtn?.removeAttribute('aria-pressed');
      selectedBtn = btn;
      btn.setAttribute('aria-pressed', 'true');
      const { close, panel } = lex.render(sel);
      close.addEventListener('click', () => closeLex(true));
      app.dataset.lex = 'open';
      announce(`${sel.text}, ${sel.pinyin}: pannello della parola aperto`);
      // Sovrapposizione (telefono/tablet): il focus passa al pannello. Desktop: colonna fissa, il focus resta.
      if (!isDesktop()) {
        panel.tabIndex = -1;
        panel.focus({ preventScroll: true });
      }
      // Nessuna chiamata all'adattatore: la riproduzione non si ferma.
    }
    list.addEventListener('click', (e) => {
      const w = e.target.closest('.word');
      if (w) return selectWord(w);
      const t = e.target.closest('.cue-time');
      if (t) seekTo(cues[Number(t.closest('.cue').dataset.i)].start);
    });
    app.dataset.lex = 'closed';

    // ───────── Seguire la frase attiva ─────────
    let following = true;
    let lastActive = -2;
    const scrollToActive = () => {
      const li = cueEls[session.state.activeIndex];
      li?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    };
    const stopFollowing = () => {
      following = false;
      follow.hidden = cues.length === 0;
    };
    const userScroll = ['wheel', 'touchmove'];
    userScroll.forEach((ev) => {
      list.addEventListener(ev, stopFollowing, { passive: true });
      win.addEventListener(ev, stopFollowing, { passive: true });
    });
    win.addEventListener('keydown', onScrollKey);
    function onScrollKey(e) {
      if (
        ['PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key) &&
        !e.target.closest?.('input,button,textarea')
      ) {
        stopFollowing();
      }
    }
    follow.addEventListener('click', () => {
      following = true;
      follow.hidden = true;
      scrollToActive();
    });

    // ───────── Applicazione di stato e preferenze ─────────
    const el$ = (sel) => controls.querySelector(sel);
    const seek = el$('[data-seek]');
    const playBtn = el$('[data-play]');
    const loopBtn = el$('[data-loop]');
    const segBtn = el$('[data-segment]');
    const rateBtn = el$('[data-rate]');
    const segStatus = el$('[data-segment-status]');
    let dragging = false;

    const STATE_LABEL = { past: 'già ascoltata', active: 'in corso', future: 'successiva' };
    function applyState(st) {
      const states = cueStates(cues, st.timeMs);
      cueEls.forEach((li, i) => {
        if (li.dataset.state !== states[i]) {
          li.dataset.state = states[i];
          if (states[i] === 'active') li.setAttribute('aria-current', 'true');
          else li.removeAttribute('aria-current');
          const b = li.querySelector('.cue-time');
          b.setAttribute(
            'aria-label',
            `Vai a ${formatTime(cues[i].start)}, frase ${STATE_LABEL[states[i]]}`,
          );
        }
      });
      if (st.activeIndex !== lastActive) {
        lastActive = st.activeIndex;
        if (following && st.activeIndex >= 0) scrollToActive();
      }
      playBtn.setAttribute('aria-label', st.playing ? 'Metti in pausa' : 'Riproduci');
      playBtn
        .querySelector('use')
        .setAttribute('href', `${ICONS}#${st.playing ? 'pause' : 'play'}`);
      loopBtn.setAttribute('aria-pressed', String(Boolean(st.loop.sentence)));
      segBtn.setAttribute('aria-pressed', String(st.segmentPhase === 'on'));
      const startMs = st.loop.segmentStart?.start ?? st.loop.segmentStart;
      const segText = {
        off: '',
        'pick-end': `Segmento: inizio a ${formatTime(startMs ?? 0)}. Premi A–B di nuovo per segnare la fine.`,
        on: st.loopRange
          ? `Segmento ripetuto: ${formatTime(st.loopRange.start)}–${formatTime(st.loopRange.end)}. Premi A–B per smettere.`
          : '',
      }[st.segmentPhase];
      segStatus.textContent = segText;
      segBtn.setAttribute(
        'aria-label',
        {
          off: "Ripeti segmento A–B: segna l'inizio",
          'pick-end': 'Ripeti segmento A–B: segna la fine',
          on: 'Smetti di ripetere il segmento A–B',
        }[st.segmentPhase],
      );
      rateBtn.setAttribute('aria-label', `Velocità ${st.rate}×, cambia`);
      rateBtn.querySelector('[data-rate-text]').textContent = `${st.rate}×`;
      const dur = Math.max(st.durationMs, 0);
      seek.max = String(dur);
      if (!dragging) seek.value = String(Math.min(st.timeMs, dur));
      const label = `${formatTime(st.timeMs)} di ${formatTime(dur)}`;
      seek.setAttribute('aria-valuetext', label);
      el$('[data-time]').textContent = formatTime(st.timeMs);
      el$('[data-duration]').textContent = formatTime(dur);
      root.dataset.playing = String(st.playing);
    }

    function applyPrefs() {
      const p = prefs();
      const layers = layersFor(p.mode, p.custom);
      root.dataset.readerMode = p.mode;
      root.dataset.zh = layers.zh ? 'on' : 'off';
      root.dataset.py = layers.py ? 'on' : 'off';
      root.dataset.tr = layers.tr ? 'on' : 'off';
      root.dataset.readerPlacement = p.placement;
      root.dataset.readerSize = p.size;
      for (const m of MODES) modeBtns[m].setAttribute('aria-pressed', String(m === p.mode));
      for (const v of PLACEMENTS)
        placement.btns[v].setAttribute('aria-pressed', String(v === p.placement));
      for (const v of SIZES) size.btns[v].setAttribute('aria-pressed', String(v === p.size));
      for (const l of LAYERS) layerInputs[l].checked = p.custom[l];
      customBox.hidden = p.mode !== 'personalizzata';
      modeHint.textContent = MODE_HINTS[p.mode];
    }

    controls.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.matches('[data-play]')) session.toggle();
      else if (b.matches('[data-prev]')) session.previous();
      else if (b.matches('[data-next]')) session.next();
      else if (b.matches('[data-loop]')) session.toggleSentenceLoop();
      else if (b.matches('[data-segment]')) session.stepSegmentLoop();
      else if (b.matches('[data-rate]')) session.cycleRate();
    });
    seek.addEventListener('input', () => {
      dragging = true;
      session.seekMs(Number(seek.value));
    });
    seek.addEventListener('change', () => (dragging = false));
    seek.addEventListener('blur', () => (dragging = false));

    const unsubscribe = session.subscribe(applyState);
    let raf = 0;
    const loop = () => {
      session.tick();
      raf = adapter.paused ? 0 : win.requestAnimationFrame(loop);
    };
    const offs = [
      adapter.on('time', () => session.tick()),
      adapter.on('play', () => {
        if (!raf) raf = win.requestAnimationFrame(loop);
        session.tick();
      }),
      adapter.on('pause', () => session.tick()),
      adapter.on('ended', () => session.tick()),
      adapter.on('duration', () => session.tick()),
      adapter.on('rate', () => session.tick()),
      adapter.on('error', () => {
        stage.append(
          mk(
            'p',
            'gloss',
            'Non riesco a riprodurre questo file. Controlla che il formato sia supportato.',
          ),
        );
      }),
    ];

    applyPrefs();
    applyState(session.state);
    h.focus({ preventScroll: true });

    current = {
      session,
      closeLex,
      destroy() {
        offs.forEach((off) => off?.());
        unsubscribe();
        win.cancelAnimationFrame(raf);
        userScroll.forEach((ev) => win.removeEventListener(ev, stopFollowing));
        win.removeEventListener('keydown', onScrollKey);
        adapter.pause();
        adapter.destroy?.();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        lex.clear();
        app.dataset.lex = 'closed';
        host.replaceChildren();
      },
    };
  }

  function close() {
    current?.destroy();
    current = null;
  }

  return {
    open,
    close,
    isOpen: () => current !== null,
    message: showMessage,
    closeLex: (restoreFocus = false) => current?.closeLex(restoreFocus),
    get session() {
      return current?.session ?? null;
    },
  };
}
