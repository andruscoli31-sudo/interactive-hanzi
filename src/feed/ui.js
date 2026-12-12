// Vista del Feed: bacheca a colonne (stile Pinterest) che mescola contenuti nuovi e salvati, filtri a pillole per tipologia,
// «Solo salvati» e menu per fonte, scorrimento a pagine, aggiunta di fonti RSS (con anteprima), link manuali, gestione delle fonti.
// La logica (cache, unione, dedup) è in store.js; qui solo DOM. Testi in italiano, nessun testo completo degli articoli.
import { EXPLANATION } from '../recommend/score.js';
import {
  TYPES,
  TYPE_LABELS,
  addSource,
  addManualItem,
  mergeItems,
  removeSource,
  setSourceEnabled,
  refreshAll,
} from './store.js';
import {
  buildCards,
  cardFromItem,
  filterCards,
  countByType,
  paginate,
  distribute,
  columnsFor,
  thumbRatio,
} from './view.js';
import { needsImage } from './thumbs.js';
import { rotateCards, openedKey, inCooldown, DEFAULT_COOLDOWN_DAYS } from './rotation.js';
import { videoIdFromUrl } from '../youtube/content.js';
import { createTitlePinyin } from './pinyin.js';
import { createSheet } from './sheet.js';
import { createLongPress } from './longpress.js';
import { createPinSheet } from './pin-sheet.js';

const DATE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
const KIND_LABEL = { rss: 'RSS', manual: 'Link manuali', youtube: 'YouTube' };

// Fonti di partenza (feed pubblici in cinese semplificato, verificati con la funzione `feed`).
const SUGGESTED = [
  { title: 'BBC 中文', url: 'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml', type: 'news' },
  { title: 'DW 中文', url: 'https://rss.dw.com/xml/rss-chi-all', type: 'news' },
];

const SKELETON = `
  <div class="feed-head">
    <button class="btn btn-primary feed-add" type="button" data-act="add-source" aria-label="Aggiungi una fonte" aria-expanded="false" aria-controls="sheet-source">
      <svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#plus" /></svg>
    </button>
    <button class="btn btn-secondary" type="button" data-act="refresh">Aggiorna</button>
  </div>

  <div class="feed-sheet" id="sheet-source" data-sheet role="dialog" aria-labelledby="fs-title" hidden>
    <form class="feed-form" id="form-source" data-form="source" novalidate>
      <h3 class="title" id="fs-title">Nuova fonte RSS</h3>
      <div class="feed-field"><label for="fs-url">Indirizzo del feed</label>
        <input id="fs-url" name="url" type="url" inputmode="url" autocomplete="off" placeholder="https://esempio.cn/rss.xml" required /></div>
      <div class="feed-field"><label for="fs-type">Tipologia</label>
        <select id="fs-type" name="type"></select></div>
      <div class="feed-actions-row">
        <button class="btn btn-primary" type="submit">Anteprima</button>
        <button class="btn btn-secondary" type="button" data-cancel>Annulla</button>
      </div>
      <div class="feed-error-box">
        <p class="feed-error" role="alert" data-error></p>
        <button class="btn btn-secondary" type="button" data-source-retry hidden>Riprova</button>
      </div>
      <div class="feed-preview" data-preview aria-live="polite" hidden></div>
    </form>
  </div>

  <p class="gloss feed-note" data-note hidden></p>
  <div class="feed-pills feed-views" role="group" aria-label="Vista del Feed" data-views>
    <button class="pill" type="button" data-view="feed" aria-pressed="true">Feed</button>
    <button class="pill" type="button" data-view="recent" aria-pressed="false">Recenti</button>
  </div>
  <div class="feed-filters">
    <div class="feed-pills" role="group" aria-label="Filtra per tipologia" data-filters></div>
    <div class="feed-field feed-field--inline"><label for="feed-source">Fonte</label><select id="feed-source" data-source-filter></select></div>
  </div>

  <details class="feed-tools" data-tools>
    <summary>Fonti e link</summary>
  <div class="feed-toolbar">
    <button class="btn btn-secondary" type="button" data-act="source" aria-expanded="false" aria-controls="sheet-source">Aggiungi fonte RSS</button>
    <button class="btn btn-secondary" type="button" data-act="link" aria-expanded="false" aria-controls="form-link">Aggiungi un link</button>
  </div>

  <form class="feed-form" id="form-link" data-form="link" hidden novalidate>
    <h3 class="title">Nuovo link</h3>
    <div class="feed-field"><label for="fl-url">Indirizzo della pagina</label>
      <input id="fl-url" name="url" type="url" inputmode="url" autocomplete="off" placeholder="https://esempio.cn/articolo" required /></div>
    <div class="feed-actions-row">
      <button class="btn btn-primary" type="submit">Recupera titolo ed estratto</button>
      <button class="btn btn-secondary" type="button" data-cancel>Annulla</button>
    </div>
    <p class="feed-error" role="alert" data-error></p>
    <div class="feed-step2" data-step2 hidden>
      <div class="feed-field"><label for="fl-title">Titolo</label><input id="fl-title" name="title" type="text" autocomplete="off" /></div>
      <div class="feed-field"><label for="fl-type">Tipologia</label><select id="fl-type" name="type"></select></div>
      <p class="gloss" data-excerpt></p>
      <button class="btn btn-primary" type="button" data-add-link>Aggiungi al feed</button>
    </div>
  </form>

  <section class="feed-suggested" aria-labelledby="h-sugg" data-suggested>
    <h3 class="title" id="h-sugg">Fonti suggerite</h3>
    <p class="gloss">Tocca per vedere l'anteprima e aggiungere la fonte.</p>
    <div class="feed-actions-row" data-suggested-list></div>
  </section>

  <details class="feed-sources" data-sources-box>
    <summary>Fonti</summary>
    <ul class="feed-source-list" data-sources></ul>
    <p class="gloss" data-sources-empty>Nessuna fonte aggiunta.</p>
  </details>
  </details>
  <section class="feed-foryou" aria-labelledby="h-foryou" data-foryou hidden>
    <h3 class="title" id="h-foryou">Per te</h3>
    <ul class="feed-list" data-foryou-list></ul>
    <details class="feed-howto"><summary>Come si calcola il punteggio</summary><ul data-howto></ul></details>
  </section>
  <p class="gloss" data-foryou-empty hidden>Per ricevere consigli salva qualche parola o scegli i tuoi interessi in Impostazioni.</p>

  <div class="feed-masonry" data-list></div>
  <div class="feed-more" data-more-box hidden>
    <button class="btn btn-secondary" type="button" data-more>Mostra altri</button>
  </div>
  <div class="empty-state" data-empty>
    <svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#feed" /></svg>
    <h3>Il feed è vuoto</h3>
    <p>Aggiungi una fonte RSS o un link: qui compariranno titolo, fonte, tipologia ed estratto. Il testo completo resta sul sito originale.</p>
  </div>

  <div class="feed-toast" data-toast hidden>
    <p class="toast"><svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#check" /></svg><span data-toast-text></span></p>
  </div>
  <p class="visually-hidden" role="status" data-live></p>
`;

export function initFeed({
  doc,
  win,
  host,
  store,
  api,
  recommendations = null,
  getSaved = () => [],
  beforeOpen = () => {},
  titlePinyin = createTitlePinyin(),
  thumbs = null,
  opened = null,
  getCooldownDays = () => DEFAULT_COOLDOWN_DAYS,
  now = () => Date.now(),
  pins = null, // { folders, pin, create, countFor } (src/app.js): senza, nessun pin nel Feed
}) {
  host.innerHTML = SKELETON;
  const $ = (sel) => host.querySelector(sel);
  const filter = { type: null, sourceId: null, onlySaved: false };
  let view = 'feed'; // 'feed' (mai aperti + scaduti dal raffreddamento) · 'recent' (aperti, ultima apertura per prima)
  let dirty = false; // un contenuto è stato aperto: il Feed si ridisegna al ritorno (syncOpened)
  let pages = 1; // scorrimento a pagine: le pagine mostrate si accumulano finché non cambia un filtro
  const typeOptions = TYPES.map((t) => `<option value="${t}">${TYPE_LABELS[t]}</option>`).join('');
  $('#fs-type').innerHTML = typeOptions;
  $('#fl-type').innerHTML = typeOptions;
  $('#fs-type').value = 'news';

  const live = (msg) => {
    const el = $('[data-live]');
    el.textContent = '';
    win.setTimeout(() => (el.textContent = msg), 30);
  };
  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  // ───────── Elenco e filtri ─────────
  // ───────── Card, colonne, pagine ─────────
  const allCards = () =>
    buildCards({ items: store.data.items, sources: store.data.sources, saved: getSaved() });
  const cardById = (id) => allCards().find((c) => c.id === id) ?? null;
  // Rotazione: i contenuti aperti escono dal Feed e vanno in «Recenti» (src/feed/rotation.js, logica pura).
  const split = () =>
    rotateCards(allCards(), opened?.all() ?? {}, { now: now(), cooldownDays: getCooldownDays() });
  const viewCards = () => (view === 'recent' ? split().recent : split().main);
  const filtered = () => filterCards(viewCards(), filter, store.visibleTypes);
  const KIND_ICON = { video: 'video', music: 'music', news: 'news', blog: 'book', text: 'book' };
  const mqWide = win.matchMedia('(min-width: 1100px)');
  const columns = () => columnsFor(mqWide.matches ? 1100 : 0);

  function renderFilters() {
    const counts = countByType(viewCards(), { sourceId: filter.sourceId }, store.visibleTypes);
    const box = $('[data-filters]');
    box.replaceChildren();
    for (const t of [null, ...TYPES]) {
      if (t && store.visibleTypes && !store.visibleTypes.includes(t)) continue; // Impostazioni › Contenuti
      const n = t ? counts[t] : counts.all;
      if (t && !n && filter.type !== t) continue; // tipologie senza elementi non sono proposte
      const b = el('button', 'pill', `${t ? TYPE_LABELS[t] : 'Tutto'} (${n})`);
      b.type = 'button';
      b.dataset.type = t ?? '';
      b.setAttribute('aria-pressed', String(filter.type === t));
      box.append(b);
    }
    // «Solo salvati»: si somma agli altri filtri (stato scritto dalla spunta e da aria-pressed, non solo dal colore).
    const sv = el('button', 'pill', `Solo salvati (${counts.saved})`);
    sv.type = 'button';
    sv.dataset.onlySaved = '';
    sv.setAttribute('aria-pressed', String(filter.onlySaved));
    box.append(sv);
    const nRecent = filterCards(split().recent, {}, store.visibleTypes).length;
    for (const b of host.querySelectorAll('[data-view]')) {
      const on = b.dataset.view === view;
      b.setAttribute('aria-pressed', String(on));
      if (b.dataset.view === 'recent') b.textContent = `Recenti (${nRecent})`;
    }
    const sel = $('[data-source-filter]');
    sel.replaceChildren(new Option('Tutte le fonti', ''));
    for (const s of store.data.sources) sel.append(new Option(s.title, s.id));
    sel.value = filter.sourceId ?? '';
  }

  const dateText = (c) => (c.date ? DATE.format(new Date(c.date)) : null);

  const placeholderHtml = (c) =>
    `<svg class="icon icon--stage"><use href="src/design/icons.svg#${KIND_ICON[c.type] ?? 'link'}"/></svg>`;
  /** Mostra l'immagine (se c'è) altrimenti il segnaposto; se l'immagine non si carica torna al segnaposto. */
  function showThumb(thumb, c, url) {
    thumb.querySelector('img, svg')?.remove();
    if (url) {
      const img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        img.remove();
        thumb.insertAdjacentHTML('afterbegin', placeholderHtml(c));
      });
      img.src = url;
      thumb.prepend(img);
    } else {
      thumb.insertAdjacentHTML('afterbegin', placeholderHtml(c));
    }
  }
  // Card senza immagine: quando compaiono sullo schermo se ne chiede una alla funzione `feed` (poche alla volta, con cache).
  const pending = new Set();
  const thumbObserver =
    thumbs && win.IntersectionObserver
      ? new win.IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (!e.isIntersecting) continue;
              const art = e.target;
              thumbObserver.unobserve(art);
              const card = allCards().find((x) => x.id === art.dataset.id);
              if (!card) continue;
              thumbs.load(card.url).then((url) => {
                if (!url || !art.isConnected) return;
                card.thumb = url;
                showThumb(art.querySelector('.feed-thumb'), card, url);
              });
            }
          },
          { rootMargin: '200px 0px' },
        )
      : null;
  const watchThumbs = () => {
    for (const art of pending) if (art.isConnected) thumbObserver?.observe(art);
    pending.clear();
  };

  function cardEl(c) {
    const art = el('article', 'feed-card feed-card--pin');
    art.dataset.id = c.id;
    art.dataset.type = c.type;
    if (c.saved) art.dataset.saved = '';
    // Miniatura: immagine nota (feed, copertina YouTube) o, per le card visibili, quella della pagina; altrimenti il segnaposto.
    const thumb = el('div', `feed-thumb thumb--${c.type} ratio--${thumbRatio(c)}`);
    thumb.setAttribute('aria-hidden', 'true');
    const wantsPage = thumbs && needsImage(c);
    const cached = wantsPage ? thumbs.peek(c.url) : undefined; // già chiesta in passato: nessuna rete
    showThumb(thumb, c, c.thumb ?? cached ?? null);
    if (wantsPage && cached === undefined) pending.add(art);
    const kind = el('span', 'feed-kind', TYPE_LABELS[c.type] ?? 'Altro');
    thumb.append(kind);
    const body = el('div', 'feed-body');
    const h = el('h3', 'feed-title');
    const a = el('a', null, c.title);
    a.href = c.route;
    a.dataset.go = c.route.slice(1);
    if (/^zh/.test(c.language ?? '')) a.lang = c.language;
    if (c.route.startsWith('#leggi/yt-')) a.dataset.openVideo = c.route.slice('#leggi/yt-'.length);
    a.addEventListener('click', () => beforeOpen(c));
    h.append(a);
    const py = el('p', 'pinyin feed-pinyin');
    py.dataset.py = '';
    py.textContent = titlePinyin.peek(c.title) ?? '';
    py.hidden = !py.textContent;
    const meta = el('p', 'feed-meta');
    meta.append(el('span', 'tag', TYPE_LABELS[c.type] ?? 'Altro'));
    const bits = [c.source, dateText(c)].filter(Boolean);
    meta.append(el('span', 'timestamp', ` ${bits.join(' · ')}`));
    if (c.language === 'zh-Hant') meta.append(el('span', 'timestamp', ' · caratteri tradizionali'));
    if (c.openedAt) {
      // Lo stato non dipende dal colore: sempre una frase («Aperto il …»), in Recenti e per i contenuti tornati nel Feed.
      const op = el(
        'span',
        'timestamp feed-opened',
        view === 'recent'
          ? ` · Aperto il ${DATE.format(new Date(c.openedAt))}, ${TIME.format(new Date(c.openedAt))}`
          : ` · Già aperto il ${DATE.format(new Date(c.openedAt))}`,
      );
      op.dataset.opened = '';
      meta.append(op);
    }
    if (c.saved) {
      const sv = el('span', 'feed-saved', 'Salvato');
      sv.dataset.saved = '';
      sv.title = `${c.savedCount} ${c.savedCount === 1 ? 'salvataggio' : 'salvataggi'}`;
      meta.append(sv);
    }
    body.append(h, py, meta);
    art.append(thumb, body);
    if (pins) {
      // Alternativa accessibile alla pressione lunga: un pulsante vero (tastiera, lettore di schermo, mouse).
      const n = pins.countFor(c);
      if (n) {
        const pinned = el('span', 'feed-saved', n === 1 ? 'In 1 cartella' : `In ${n} cartelle`);
        pinned.dataset.pinned = '';
        meta.append(pinned);
      }
      const pb = el('button', 'feed-pin');
      pb.type = 'button';
      pb.dataset.pin = '';
      pb.setAttribute('aria-label', `Salva «${c.title}» in una cartella`);
      pb.setAttribute('aria-haspopup', 'dialog');
      pb.innerHTML =
        '<svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#folder" /></svg>';
      art.append(pb);
    }
    return art;
  }

  // Il pinyin si riempie dopo il primo disegno (la libreria si carica su richiesta).
  async function fillPinyin(scope) {
    for (const art of scope.querySelectorAll('.feed-card--pin')) {
      const py = art.querySelector('[data-py]');
      if (!py || py.textContent) continue;
      const text = art.querySelector('.feed-title a')?.textContent ?? '';
      const v = await titlePinyin.of(text);
      if (v && py.isConnected) {
        py.textContent = v;
        py.hidden = false;
      }
    }
  }

  let drawn = { ids: [], cols: 0, key: '' };
  function renderList({ append = false } = {}) {
    const all = filtered();
    const { visible, hasMore } = paginate(all, pages);
    const list = $('[data-list]');
    const n = columns();
    const cols = distribute(visible, n);
    const key = JSON.stringify([filter, n, store.visibleTypes, view]);
    const ids = visible.map((c) => c.id);
    const samePrefix =
      append && drawn.key === key && drawn.cols === n && drawn.ids.every((id, i) => id === ids[i]);
    if (samePrefix && list.querySelector('.feed-col')) {
      // Le card già disegnate restano dove sono (la distribuzione è stabile): si aggiungono solo le nuove.
      const have = new Set(drawn.ids);
      cols.forEach((col, i) => {
        const colEl = list.children[i];
        for (const c of col) if (!have.has(c.id)) colEl.append(cardEl(c));
      });
    } else {
      list.replaceChildren();
      if (!all.length && store.data.items.length + getSaved().length) {
        const none = viewCards().length === 0;
        list.append(
          el(
            'p',
            'gloss',
            view === 'recent' && none
              ? 'Non hai ancora aperto nessun contenuto: quelli che apri compaiono qui.'
              : view === 'feed' && none
                ? 'Hai aperto tutto: i contenuti già visti sono in «Recenti» e tornano nel Feed dopo il periodo di raffreddamento.'
                : 'Nessun elemento con questi filtri.',
          ),
        );
      } else {
        cols.forEach((col) => {
          const colEl = el('div', 'feed-col');
          for (const c of col) colEl.append(cardEl(c));
          list.append(colEl);
        });
      }
    }
    drawn = { ids, cols: n, key };
    $('[data-more-box]').hidden = !hasMore;
    if (hasMore) $('[data-more]').textContent = `Mostra altri (${all.length - visible.length})`;
    $('[data-empty]').hidden = all.length > 0 || store.data.items.length + getSaved().length > 0;
    fillPinyin(list);
    watchThumbs();
  }

  function renderSources() {
    const ul = $('[data-sources]');
    ul.replaceChildren();
    const sources = store.data.sources;
    $('[data-sources-empty]').hidden = sources.length > 0;
    $('[data-sources-box] summary').textContent = `Fonti (${sources.length})`;
    for (const s of sources) {
      const li = el('li', 'feed-source');
      const info = el('div', 'feed-source-info');
      info.append(el('strong', null, s.title));
      const when = s.last_fetched_at
        ? `aggiornata alle ${TIME.format(new Date(s.last_fetched_at))}`
        : s.kind === 'rss'
          ? 'mai aggiornata'
          : '';
      info.append(
        el(
          'span',
          'timestamp',
          ` ${[KIND_LABEL[s.kind], TYPE_LABELS[s.category], when].filter(Boolean).join(' · ')}`,
        ),
      );
      if (s.metadata?.error)
        info.append(el('p', 'feed-error', `Ultimo errore: ${s.metadata.error}`));
      const on = doc.createElement('input');
      on.type = 'checkbox';
      on.checked = s.enabled;
      on.dataset.toggle = s.id;
      const label = el('label', 'reader-check');
      label.append(on, el('span', null, 'Attiva'));
      const rm = el('button', 'btn btn-secondary', 'Rimuovi');
      rm.type = 'button';
      rm.dataset.remove = s.id;
      rm.setAttribute('aria-label', `Rimuovi la fonte ${s.title}`);
      li.append(info, label, rm);
      ul.append(li);
    }
  }

  function renderSuggested() {
    const have = new Set(
      store.data.sources.map((s) => (s.url ?? '').replace(/\/+$/, '').toLowerCase()),
    );
    const list = $('[data-suggested-list]');
    list.replaceChildren();
    for (const sug of SUGGESTED) {
      if (have.has(sug.url.toLowerCase())) continue;
      const b = el('button', 'btn btn-secondary', sug.title);
      b.type = 'button';
      b.dataset.suggest = sug.url;
      b.setAttribute('aria-label', `Aggiungi la fonte suggerita ${sug.title}`);
      b.addEventListener('click', () => {
        toggleForm('source', true);
        forms.source.elements.url.value = sug.url;
        forms.source.elements.type.value = sug.type;
        forms.source.requestSubmit();
      });
      list.append(b);
    }
    $('[data-suggested]').hidden = !list.children.length;
  }

  function renderForYou() {
    const box = $('[data-foryou]');
    const empty = $('[data-foryou-empty]');
    const days = getCooldownDays();
    const recs = (recommendations ? recommendations() : []).filter(
      (r) => !inCooldown(opened?.get(openedKey(cardFromItem(r.item))), now(), days),
    );
    box.hidden = !recs.length || view === 'recent';
    empty.hidden =
      Boolean(recs.length) || !recommendations || !store.data.items.length || view === 'recent';
    const list = $('[data-foryou-list]');
    list.replaceChildren();
    for (const r of recs) {
      const li = el('li');
      const card = el('article', 'feed-card');
      card.dataset.score = String(r.score);
      const h = el('h4', 'feed-title');
      const rc = cardFromItem(r.item);
      const a = el('a', null, r.item.title);
      a.href = rc.route;
      a.dataset.go = rc.route.slice(1);
      a.addEventListener('click', () => beforeOpen(rc));
      if (/^zh/.test(r.item.language ?? '')) a.lang = r.item.language;
      h.append(a);
      const why = el('ul', 'feed-reasons');
      for (const reason of r.reasons)
        why.append(el('li', null, `${reason.text} (+${reason.points})`));
      card.append(h, el('p', 'timestamp', `Punteggio ${r.score}`), why);
      li.append(card);
      list.append(li);
    }
    const how = $('[data-howto]');
    if (!how.children.length) for (const line of EXPLANATION) how.append(el('li', null, line));
  }

  function renderAll() {
    renderForYou();
    if (filter.sourceId && !store.data.sources.some((s) => s.id === filter.sourceId))
      filter.sourceId = null;
    renderFilters();
    renderList();
    renderSources();
    renderSuggested();
    const note = $('[data-note]');
    note.hidden = api.configured;
    note.textContent = api.configured
      ? ''
      : 'I siti non si possono caricare: manca la chiave pubblica del progetto. Inseriscila in Impostazioni › Account e sincronizzazione. Puoi comunque aggiungere link scrivendo tu il titolo.';
    $('[data-act=refresh]').disabled =
      !api.configured || !store.data.sources.some((s) => s.kind === 'rss');
  }

  // ───────── Moduli ─────────
  const forms = { source: $('[data-form=source]'), link: $('[data-form=link]') };
  // Il modulo della fonte sta in un pannello (foglio dal basso su telefono, sopra il feed su tablet): lo apre il «+» o «Aggiungi fonte RSS».
  const sourceSheet = createSheet({
    panel: $('[data-sheet]'),
    primary: $('[data-act=add-source]'),
    triggers: [$('[data-act=add-source]'), $('[data-act=source]')],
    focusFirst: () => forms.source.elements.url.focus(),
  });
  host.addEventListener('keydown', (e) => sourceSheet.onKey(e)); // Esc chiude il pannello da qualsiasi punto del Feed
  function toggleForm(name, open, from) {
    if (name === 'source') {
      if (open) sourceSheet.open(from);
      else sourceSheet.close();
      return;
    }
    if (open) sourceSheet.close(); // su telefono il pannello della fonte coprirebbe il modulo del link
    forms.link.hidden = !open;
    $('[data-act=link]').setAttribute('aria-expanded', String(open));
    if (open) {
      $('[data-tools]').open = true;
      forms.link.querySelector('input').focus();
    } else $('[data-act=link]').focus();
  }
  // Un errore della richiesta (retry = true) lascia il pannello aperto e offre «Riprova».
  const setError = (form, msg, retry = false) => {
    form.querySelector('[data-error]').textContent = msg ?? '';
    const r = form.querySelector('[data-source-retry]');
    if (r) r.hidden = !(retry && msg);
  };
  const validUrl = (v) => {
    try {
      return ['http:', 'https:'].includes(new URL(v.trim()).protocol);
    } catch {
      return false;
    }
  };

  let sourcePreview = null;
  forms.source.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = forms.source;
    const url = f.elements.url.value.trim();
    const type = f.elements.type.value;
    const prev = f.querySelector('[data-preview]');
    prev.hidden = true;
    sourcePreview = null;
    setError(f, '');
    if (!validUrl(url))
      return setError(f, 'Scrivi un indirizzo completo, che inizi con http:// o https://.');
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Cerco…';
    try {
      const res = await api.feed(url, type);
      sourcePreview = { url, type, ...res };
      prev.replaceChildren();
      prev.append(
        el(
          'p',
          'gloss',
          `${res.feed.title} · ${res.items.length} elementi${res.feed.language ? ` · ${res.feed.language}` : ''}`,
        ),
      );
      const ul = el('ul', 'lex-list');
      for (const it of res.items.slice(0, 5)) ul.append(el('li', 'gloss', it.title));
      prev.append(ul);
      if (res.feed.language === 'zh-Hant') {
        prev.append(
          el(
            'p',
            'gloss',
            'Questa fonte usa i caratteri tradizionali: l’app oggi segmenta e legge solo il cinese semplificato.',
          ),
        );
      }
      const ok = el('button', 'btn btn-primary', 'Aggiungi questa fonte');
      ok.type = 'button';
      ok.dataset.confirmSource = '';
      prev.append(ok);
      prev.hidden = false;
      live(`Anteprima pronta: ${res.items.length} elementi.`);
    } catch (err) {
      setError(f, err.message, Boolean(err.code));
      if (err.feeds?.length) {
        prev.replaceChildren(el('p', 'gloss', 'Ho trovato questi feed nella pagina:'));
        for (const found of err.feeds.slice(0, 4)) {
          const b = el('button', 'btn btn-secondary', found.title || found.url);
          b.type = 'button';
          b.dataset.useFeed = found.url;
          prev.append(b);
        }
        prev.hidden = false;
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'Anteprima';
    }
  });
  forms.source.addEventListener('click', (e) => {
    if (e.target.closest('[data-source-retry]')) forms.source.requestSubmit();
    const use = e.target.closest('[data-use-feed]');
    if (use) {
      forms.source.elements.url.value = use.dataset.useFeed;
      forms.source.requestSubmit();
    }
    if (e.target.closest('[data-confirm-source]') && sourcePreview) {
      const { url, type, feed, items } = sourcePreview;
      const r = addSource(store, {
        kind: 'rss',
        title: feed.title,
        url,
        category: type,
        metadata: { site: feed.link, language: feed.language },
      });
      if (r.status === 'duplicate') {
        setError(forms.source, 'Questa fonte è già nell’elenco.');
        return;
      }
      mergeItems(store, r.source.id, items);
      forms.source.reset();
      $('#fs-type').value = 'news';
      forms.source.querySelector('[data-preview]').hidden = true;
      sourcePreview = null;
      setError(forms.source, '');
      toggleForm('source', false);
      renderAll();
      live(`Fonte aggiunta: ${feed.title}, ${items.length} elementi.`);
    }
  });

  let pagePreview = null;
  forms.link.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = forms.link;
    const url = f.elements.url.value.trim();
    setError(f, '');
    pagePreview = null;
    if (!validUrl(url))
      return setError(f, 'Scrivi un indirizzo completo, che inizi con http:// o https://.');
    const step2 = f.querySelector('[data-step2]');
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Cerco…';
    try {
      const { page } = await api.page(url);
      pagePreview = page;
      f.elements.title.value = page.title;
      f.querySelector('#fl-type').value = page.type;
      f.querySelector('[data-excerpt]').textContent = page.excerpt
        ? `Estratto: ${page.excerpt}`
        : 'Nessun estratto trovato.';
      live('Titolo ed estratto recuperati.');
    } catch (err) {
      // Il link si può aggiungere lo stesso, con il titolo scritto a mano.
      setError(f, `${err.message} Puoi aggiungerlo comunque scrivendo tu il titolo.`);
      f.elements.title.value = '';
      f.querySelector('[data-excerpt]').textContent = '';
    } finally {
      step2.hidden = false;
      btn.disabled = false;
      btn.textContent = 'Recupera titolo ed estratto';
    }
  });
  forms.link.querySelector('[data-add-link]').addEventListener('click', () => {
    const f = forms.link;
    const url = f.elements.url.value.trim();
    const title = f.elements.title.value.trim();
    if (!title) return setError(f, 'Scrivi un titolo per il link.');
    const r = addManualItem(store, {
      title,
      url: pagePreview?.url ?? url,
      canonical_url: pagePreview?.canonical_url ?? null,
      excerpt: pagePreview?.excerpt ?? '',
      type: f.querySelector('#fl-type').value,
      language: pagePreview?.language ?? undefined,
    });
    if (r.status === 'duplicate') return setError(f, 'Questo link è già nel feed.');
    f.reset();
    f.querySelector('[data-step2]').hidden = true;
    pagePreview = null;
    toggleForm('link', false);
    renderAll();
    live(`Link aggiunto: ${title}.`);
  });
  for (const f of Object.values(forms)) {
    f.querySelector('[data-cancel]').addEventListener('click', () => {
      setError(f, '');
      toggleForm(f.dataset.form, false);
    });
  }

  // ───────── Pin: salvare una card in una cartella ─────────
  // Tre vie allo stesso foglio: pressione lunga (touch), pulsante sulla card, menu contestuale (tasto Menu / Maiusc+F10 / tasto destro).
  const pinButtonOf = (id) => host.querySelector(`.feed-card--pin[data-id="${id}"] [data-pin]`);
  let toastTimer = null;
  function toast(msg) {
    const box = $('[data-toast]');
    $('[data-toast-text]').textContent = msg;
    box.hidden = false;
    win.clearTimeout(toastTimer);
    toastTimer = win.setTimeout(() => (box.hidden = true), 4000);
  }
  const pinSheet = pins
    ? createPinSheet({
        doc,
        pins,
        say: live,
        onSaved: ({ card, path, status }) => {
          renderAll();
          pinButtonOf(card.id)?.focus();
          const msg = status === 'duplicate' ? `Era già in «${path}».` : `Salvato in «${path}».`;
          toast(msg);
          live(msg);
        },
      })
    : null;
  function openPin(card) {
    if (!pinSheet || !card) return;
    if (pinSheet.isOpen && pinSheet.card?.id === card.id) return;
    pinSheet.open(card, { focusBack: () => pinButtonOf(card.id) });
  }
  if (pinSheet) {
    const list = $('[data-list]');
    const lp = createLongPress({ onLongPress: (art) => openPin(cardById(art.dataset.id)) });
    list.addEventListener('pointerdown', (e) => {
      const art = e.target.closest('.feed-card--pin');
      if (!art || e.target.closest('[data-pin]')) return;
      lp.down({
        x: e.clientX,
        y: e.clientY,
        target: art,
        button: e.button,
        isPrimary: e.isPrimary,
      });
    });
    list.addEventListener('pointermove', (e) => lp.move({ x: e.clientX, y: e.clientY }));
    for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'dragstart'])
      list.addEventListener(t, () => lp.cancel());
    // Dopo la pressione lunga il rilascio genera un click sul titolo: va ignorato (non deve aprire la card).
    list.addEventListener(
      'click',
      (e) => {
        if (lp.consumeClick()) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
    list.addEventListener('contextmenu', (e) => {
      const art = e.target.closest('.feed-card--pin');
      if (!art) return;
      e.preventDefault(); // niente menu del browser: apre il foglio
      openPin(cardById(art.dataset.id));
    });
  }

  // ───────── Comandi ─────────
  host.addEventListener('click', async (e) => {
    const pinBtn = e.target.closest('[data-pin]');
    if (pinBtn) openPin(cardById(pinBtn.closest('.feed-card--pin').dataset.id));
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'add-source') sourceSheet.toggle($('[data-act=add-source]'));
    if (act === 'source') {
      $('[data-tools]').open = true;
      sourceSheet.toggle($('[data-act=source]'));
    }
    if (act === 'link') toggleForm('link', forms.link.hidden);
    if (act === 'refresh') {
      const btn = $('[data-act=refresh]');
      btn.disabled = true;
      $('[data-list]').setAttribute('aria-busy', 'true');
      live('Aggiorno le fonti…');
      const res = await refreshAll(store, { api, force: true });
      $('[data-list]').removeAttribute('aria-busy');
      renderAll();
      const errors = [...res.values()].filter((r) => r.status === 'error').length;
      const added = [...res.values()].reduce((n, r) => n + (r.added ?? 0), 0);
      live(
        `Aggiornamento finito: ${added} nuovi elementi${errors ? `, ${errors} fonti con errore` : ''}.`,
      );
    }
    const viewBtn = e.target.closest('button[data-view]');
    if (viewBtn && viewBtn.dataset.view !== view) {
      view = viewBtn.dataset.view;
      pages = 1;
      dirty = false;
      renderAll();
      host.querySelector(`button[data-view="${view}"]`)?.focus();
      live(`${view === 'recent' ? 'Recenti' : 'Feed'}: ${filtered().length} elementi.`);
    }
    const typeBtn = e.target.closest('button[data-type]');
    if (typeBtn) {
      filter.type = typeBtn.dataset.type || null;
      pages = 1;
      renderAll();
      host.querySelector(`button[data-type="${filter.type ?? ''}"]`)?.focus();
      live(`${filtered().length} elementi.`);
    }
    if (e.target.closest('[data-only-saved]')) {
      filter.onlySaved = !filter.onlySaved;
      pages = 1;
      renderAll();
      host.querySelector('[data-only-saved]')?.focus();
      live(`${filtered().length} elementi.`);
    }
    if (e.target.closest('[data-more]')) showMore(true);
    const rm = e.target.closest('[data-remove]');
    if (rm) {
      if (rm.dataset.armed) {
        removeSource(store, rm.dataset.remove);
        renderAll();
        $('[data-sources-box] summary').focus();
        live('Fonte rimossa.');
      } else {
        rm.dataset.armed = '1';
        rm.textContent = 'Conferma rimozione';
        win.setTimeout(() => {
          if (rm.isConnected) {
            delete rm.dataset.armed;
            rm.textContent = 'Rimuovi';
          }
        }, 4000);
      }
    }
  });
  host.addEventListener('change', (e) => {
    if (e.target.matches('[data-source-filter]')) {
      filter.sourceId = e.target.value || null;
      pages = 1;
      renderAll();
      live(`${filtered().length} elementi.`);
    }
    if (e.target.matches('[data-toggle]')) {
      setSourceEnabled(store, e.target.dataset.toggle, e.target.checked);
      renderAll();
    }
  });

  // Scorrimento infinito: un osservatore sul pulsante «Mostra altri» carica la pagina successiva quando sta per comparire.
  // Il pulsante resta (tastiera, lettori di schermo, niente IntersectionObserver): è la stessa azione a pagine.
  const moreBox = () => $('[data-more-box]');
  const nearEnd = () => {
    const box = moreBox();
    return !box.hidden && box.getBoundingClientRect().top < win.innerHeight + 400;
  };
  function showMore(manual = false) {
    const before = new Set(drawn.ids);
    pages += 1;
    renderList({ append: true });
    if (manual) {
      // Il focus passa alla prima card nuova: chi usa la tastiera continua da dove era arrivato.
      const fresh = [...host.querySelectorAll('.feed-card--pin')].find(
        (a) => !before.has(a.dataset.id),
      );
      fresh?.querySelector('.feed-title a')?.focus();
    } else if (nearEnd()) {
      // L'osservatore non scatta di nuovo se il fondo resta in vista: si continua finché lo schermo non è pieno.
      win.requestAnimationFrame(() => nearEnd() && showMore());
    }
    if (manual) live(`${drawn.ids.length} elementi mostrati.`);
  }
  if (win.IntersectionObserver) {
    const io = new win.IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !$('[data-more-box]').hidden) showMore();
      },
      { rootMargin: '400px 0px' },
    );
    io.observe($('[data-more-box]'));
  }
  // Cambio di larghezza (rotazione del tablet): due colonne ↔ tre colonne.
  mqWide.addEventListener?.('change', () => renderList());

  // Al primo uso (nessuna fonte, nessun elemento) gli strumenti sono aperti: sono la prima cosa da fare.
  if (!store.data.sources.length && !store.data.items.length) $('[data-tools]').open = true;
  renderAll();

  // All'apertura aggiorna in silenzio le fonti scadute (la cache evita richieste ripetute).
  async function autoRefresh() {
    if (!api.configured || !store.data.sources.some((s) => s.kind === 'rss')) return;
    const res = await refreshAll(store, { api });
    if ([...res.values()].some((r) => r.status === 'updated' || r.status === 'error')) renderAll();
  }
  /** Tipologie visibili (Impostazioni › Contenuti); null = tutte. */
  function setVisibleTypes(types) {
    store.visibleTypes = Array.isArray(types) ? types : null;
    if (filter.type && store.visibleTypes && !store.visibleTypes.includes(filter.type))
      filter.type = null;
    renderAll();
  }
  /**
   * Un contenuto è stato aperto (rotta `#leggi/<id>` o `#contenuto/<id>`): lo si segna come visto, con la data di adesso.
   * Il Feed non si ridisegna subito (l'utente sta uscendo dalla vista): lo fa `syncOpened` al ritorno.
   */
  function noteOpened({ contentId = null, detailId = null } = {}) {
    if (!opened) return null;
    const cards = allCards();
    let card = null;
    if (detailId) card = cards.find((c) => c.id === detailId) ?? null;
    else if (contentId)
      card =
        cards.find((c) => c.readerKey === contentId) ??
        cards.find((c) => {
          const v = videoIdFromUrl(c.url);
          return v && `yt-${v}` === contentId;
        }) ??
        null;
    const key = card
      ? openedKey(card)
      : /^yt-.+/.test(contentId ?? '')
        ? `yt:${contentId.slice(3)}`
        : null;
    if (!key) return null; // file locali e contenuti fuori dal Feed non entrano in «Recenti»
    opened.mark(key, now());
    dirty = true;
    return key;
  }
  /** Al ritorno nel Feed: se qualcosa è stato aperto, ridisegna Feed e Recenti. */
  function syncOpened() {
    if (!dirty) return false;
    dirty = false;
    renderAll();
    return true;
  }
  return {
    refresh: autoRefresh,
    renderAll,
    filter,
    setVisibleTypes,
    cardById,
    titlePinyin,
    noteOpened,
    syncOpened,
    get view() {
      return view;
    },
  };
}
