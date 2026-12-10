// Vista del Feed: filtri per tipologia e fonte, elenco, aggiunta di fonti RSS (con anteprima), link manuali, gestione delle fonti.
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
  viewItems,
  countsByType,
  refreshAll,
} from './store.js';

const DATE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
const KIND_LABEL = { rss: 'RSS', manual: 'Link manuali', youtube: 'YouTube' };

// Fonti di partenza (feed pubblici in cinese semplificato, verificati con la funzione `feed`).
const SUGGESTED = [
  { title: 'BBC 中文', url: 'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml', type: 'news' },
  { title: 'DW 中文', url: 'https://rss.dw.com/xml/rss-chi-all', type: 'news' },
];

const SKELETON = `
  <p class="gloss feed-note" data-note hidden></p>
  <div class="feed-toolbar">
    <button class="btn btn-secondary" type="button" data-act="source" aria-expanded="false" aria-controls="form-source">Aggiungi fonte RSS</button>
    <button class="btn btn-secondary" type="button" data-act="link" aria-expanded="false" aria-controls="form-link">Aggiungi un link</button>
    <button class="btn btn-secondary" type="button" data-act="refresh">Aggiorna</button>
  </div>

  <form class="feed-form" id="form-source" data-form="source" hidden novalidate>
    <h3 class="title">Nuova fonte RSS</h3>
    <div class="feed-field"><label for="fs-url">Indirizzo del feed</label>
      <input id="fs-url" name="url" type="url" inputmode="url" autocomplete="off" placeholder="https://esempio.cn/rss.xml" required /></div>
    <div class="feed-field"><label for="fs-type">Tipologia</label>
      <select id="fs-type" name="type"></select></div>
    <div class="feed-actions-row">
      <button class="btn btn-primary" type="submit">Anteprima</button>
      <button class="btn btn-secondary" type="button" data-cancel>Annulla</button>
    </div>
    <p class="feed-error" role="alert" data-error></p>
    <div class="feed-preview" data-preview aria-live="polite" hidden></div>
  </form>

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

  <section class="feed-foryou" aria-labelledby="h-foryou" data-foryou hidden>
    <h3 class="title" id="h-foryou">Per te</h3>
    <ul class="feed-list" data-foryou-list></ul>
    <details class="feed-howto"><summary>Come si calcola il punteggio</summary><ul data-howto></ul></details>
  </section>
  <p class="gloss" data-foryou-empty hidden>Per ricevere consigli salva qualche parola o scegli i tuoi interessi in Impostazioni.</p>

  <div class="feed-filters">
    <div class="feed-pills" role="group" aria-label="Filtra per tipologia" data-filters></div>
    <div class="feed-field feed-field--inline"><label for="feed-source">Fonte</label><select id="feed-source" data-source-filter></select></div>
  </div>

  <ul class="feed-list" aria-label="Elementi del feed" data-list></ul>
  <div class="empty-state" data-empty>
    <svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#feed" /></svg>
    <h3>Il feed è vuoto</h3>
    <p>Aggiungi una fonte RSS o un link: qui compariranno titolo, fonte, tipologia ed estratto. Il testo completo resta sul sito originale.</p>
  </div>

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
  <p class="visually-hidden" role="status" data-live></p>
`;

export function initFeed({
  doc,
  win,
  host,
  store,
  api,
  recommendations = null,
  onOpenVideo = null,
}) {
  host.innerHTML = SKELETON;
  const $ = (sel) => host.querySelector(sel);
  const filter = { type: null, sourceId: null };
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
  function renderFilters() {
    const counts = countsByType(store, { sourceId: filter.sourceId });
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
    const sel = $('[data-source-filter]');
    sel.replaceChildren(new Option('Tutte le fonti', ''));
    for (const s of store.data.sources) sel.append(new Option(s.title, s.id));
    sel.value = filter.sourceId ?? '';
  }

  function renderList() {
    const items = viewItems(store, filter);
    const list = $('[data-list]');
    list.replaceChildren();
    const bySource = new Map(store.data.sources.map((s) => [s.id, s]));
    for (const it of items) {
      const li = el('li');
      const card = el('article', 'feed-card');
      const meta = el('p', 'feed-meta');
      const tag = el(
        'span',
        `tag${it.type === 'music' ? ' tag--music' : it.type === 'video' ? ' tag--audio' : ''}`,
        TYPE_LABELS[it.type] ?? 'Altro',
      );
      meta.append(tag);
      const src = bySource.get(it.source_id);
      const bits = [
        src?.title,
        it.published_at ? DATE.format(new Date(it.published_at)) : null,
      ].filter(Boolean);
      meta.append(el('span', 'timestamp', ` ${bits.join(' · ')}`));
      if (it.language === 'zh-Hant')
        meta.append(el('span', 'timestamp', ' · caratteri tradizionali'));
      const h = el('h3', 'feed-title');
      const a = el('a', null, it.title);
      a.href = it.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.append(el('span', 'visually-hidden', ' (si apre in una nuova scheda)'));
      if (/^zh/.test(it.language ?? '')) a.lang = it.language;
      h.append(a);
      card.append(meta, h);
      if (it.excerpt) {
        const p = el('p', 'feed-excerpt', it.excerpt);
        if (/^zh/.test(it.language ?? '')) p.lang = it.language;
        card.append(p);
      }
      const act = el('div', 'feed-actions-row');
      const draft = el('button', 'btn btn-secondary', 'Aggiungi alle bozze');
      draft.type = 'button';
      draft.setAttribute('aria-label', `Aggiungi alle bozze: ${it.title}`);
      draft.addEventListener('click', () =>
        doc.dispatchEvent(
          new CustomEvent('ih:add-draft', {
            detail: { kind: 'note', text: `${it.title}\n${it.url}`, announce: live },
          }),
        ),
      );
      act.append(draft);
      const vid = onOpenVideo?.(it);
      if (vid) {
        const open = el('button', 'btn btn-secondary', 'Apri nel lettore');
        open.type = 'button';
        open.setAttribute('aria-label', `Apri nel lettore: ${it.title}`);
        open.dataset.openVideo = vid;
        open.addEventListener('click', () => onOpenVideo(it, true));
        act.prepend(open);
      }
      card.append(act);
      li.append(card);
      list.append(li);
    }
    $('[data-empty]').hidden = items.length > 0 || store.data.items.length > 0;
    if (!items.length && store.data.items.length) {
      const li = el('li', 'gloss', 'Nessun elemento con questi filtri.');
      list.append(li);
    }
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
    const recs = recommendations ? recommendations() : [];
    box.hidden = !recs.length;
    empty.hidden = Boolean(recs.length) || !recommendations || !store.data.items.length;
    const list = $('[data-foryou-list]');
    list.replaceChildren();
    for (const r of recs) {
      const li = el('li');
      const card = el('article', 'feed-card');
      card.dataset.score = String(r.score);
      const h = el('h4', 'feed-title');
      const a = el('a', null, r.item.title);
      a.href = r.item.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.append(el('span', 'visually-hidden', ' (si apre in una nuova scheda)'));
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
  function toggleForm(name, open) {
    for (const [k, f] of Object.entries(forms)) {
      const show = k === name && open;
      f.hidden = !show;
      $(`[data-act=${k}]`).setAttribute('aria-expanded', String(show));
    }
    if (open) forms[name].querySelector('input').focus();
    else if (name) $(`[data-act=${name}]`)?.focus();
  }
  const setError = (form, msg) => (form.querySelector('[data-error]').textContent = msg ?? '');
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
      setError(f, err.message);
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

  // ───────── Comandi ─────────
  host.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'source' || act === 'link') toggleForm(act, forms[act].hidden);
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
    const typeBtn = e.target.closest('[data-type]');
    if (typeBtn) {
      filter.type = typeBtn.dataset.type || null;
      renderAll();
      host.querySelector(`[data-type="${filter.type ?? ''}"]`)?.focus();
      live(`${viewItems(store, filter).length} elementi.`);
    }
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
      renderAll();
      live(`${viewItems(store, filter).length} elementi.`);
    }
    if (e.target.matches('[data-toggle]')) {
      setSourceEnabled(store, e.target.dataset.toggle, e.target.checked);
      renderAll();
    }
  });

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
  return { refresh: autoRefresh, renderAll, filter, setVisibleTypes };
}
