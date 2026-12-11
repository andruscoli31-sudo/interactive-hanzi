// Vista Ricerca: due schede, «YouTube» (video nuovi da aprire nel lettore) e «Salvati» (contenuti e parole già salvati).
// Il dizionario resta nel pannello della parola. Se la ricerca YouTube non è configurata la scheda lo dice chiaramente
// e la scheda Salvati funziona comunque. Test: tests/search.test.js, tests/e2e/search.e2e.cjs.
import { SEARCH_TABS, nextTab } from './tabs.js';
import { searchSavedAll } from './saved.js';
import { reopenHash } from '../library/query.js';
import { formatTime } from '../media/subtitles.js';
import { TYPE_LABELS } from '../feed/store.js';

export function initSearch({ doc, host, repo, mountYouTube }) {
  const h = (tag, cls, text, attrs = {}) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };

  const root = h('div', 'search-view');
  const list = h('div', 'search-tabs', null, {
    role: 'tablist',
    'aria-label': 'Dove cercare',
  });
  const tabs = SEARCH_TABS.map((t, i) => {
    const b = h('button', 'search-tab', t.label, {
      type: 'button',
      role: 'tab',
      id: `tab-${t.id}`,
      'aria-controls': `tabpanel-${t.id}`,
      'data-tab': t.id,
    });
    b.dataset.index = String(i);
    return b;
  });
  list.append(...tabs);
  const panels = SEARCH_TABS.map((t) =>
    h('div', 'search-panel', null, {
      role: 'tabpanel',
      id: `tabpanel-${t.id}`,
      'aria-labelledby': `tab-${t.id}`,
      'data-tabpanel': t.id,
    }),
  );
  root.append(list, ...panels);
  host.replaceChildren(root);

  let active = 0;
  function select(i, { focus = false } = {}) {
    active = i;
    tabs.forEach((b, k) => {
      const on = k === i;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      panels[k].hidden = !on;
    });
    if (focus) tabs[i].focus();
  }
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[role=tab]');
    if (b) select(Number(b.dataset.index));
  });
  list.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const next = nextTab(active, e.key);
    if (next == null) return;
    e.preventDefault();
    select(next, { focus: true });
  });

  // ───────── Scheda YouTube ─────────
  const ytApi = mountYouTube(panels[0]);

  // ───────── Scheda Salvati ─────────
  const sp = panels[1];
  const form = h('form', 'feed-form', null, { novalidate: '', role: 'search' });
  form.addEventListener('submit', (e) => e.preventDefault());
  const q = h('input', null, null, {
    id: 'saved-q',
    type: 'search',
    name: 'q',
    autocomplete: 'off',
    placeholder: 'Parola, pinyin, significato o titolo',
    maxlength: '100',
  });
  const field = h('div', 'feed-field');
  field.append(h('label', null, 'Cerca tra i salvati', { for: 'saved-q' }), q);
  form.append(field);
  const status = h('p', 'gloss', '', { role: 'status', 'data-saved-status': '' });
  const results = h('div', 'search-results', null, { 'data-saved-results': '' });
  sp.append(form, status, results);

  function group(title, rows, make) {
    if (!rows.length) return null;
    const sec = h('section', 'search-group');
    sec.append(h('h3', 'title', `${title} (${rows.length})`));
    const ul = h('ul', 'feed-list');
    for (const r of rows) {
      const li = h('li');
      li.append(make(r));
      ul.append(li);
    }
    sec.append(ul);
    return sec;
  }
  const contentCard = (c) => {
    const card = h('article', 'feed-card');
    const meta = h('p', 'feed-meta');
    meta.append(h('span', 'tag', TYPE_LABELS[c.type] ?? 'Altro'));
    meta.append(
      h(
        'span',
        'timestamp',
        ` ${c.saves} ${c.saves === 1 ? 'salvataggio' : 'salvataggi'} (${c.words} parole, ${c.sentences} frasi)`,
      ),
    );
    card.append(meta, h('h4', 'feed-title', c.title || c.source_key, { lang: 'zh-Hans' }));
    if (c.route) {
      const a = h('a', 'btn btn-secondary', 'Apri nel lettore', { href: c.route });
      a.dataset.go = c.route.slice(1);
      a.setAttribute('aria-label', `Apri nel lettore: ${c.title}`);
      card.append(a);
    }
    return card;
  };
  const savedCard = (r) => {
    const card = h('article', 'feed-card');
    const meta = h('p', 'feed-meta');
    meta.append(h('span', 'tag', r.kind === 'word' ? 'Parola' : 'Frase'));
    if (r.content?.title) meta.append(h('span', 'timestamp', ` ${r.content.title}`));
    if (r.timestamp_ms != null)
      meta.append(h('span', 'timestamp', ` · ${formatTime(r.timestamp_ms)}`));
    card.append(meta);
    if (r.kind === 'word') {
      const t = h('h4', 'feed-title');
      t.append(
        h('span', null, r.characters, { lang: 'zh-Hans' }),
        ' ',
        h('span', 'pinyin', r.pinyin),
      );
      card.append(t);
      if (r.meaning) card.append(h('p', 'feed-excerpt', r.meaning));
    }
    if (r.sentence) card.append(h('p', 'feed-excerpt', r.sentence, { lang: 'zh-Hans' }));
    if (r.translation) card.append(h('p', 'gloss', r.translation));
    const hash = reopenHash(r);
    if (hash) {
      const a = h('a', 'btn btn-secondary', 'Riapri nel contenuto', { href: hash });
      a.dataset.go = hash.slice(1);
      a.setAttribute('aria-label', `Riapri nel contenuto: «${r.content.title}» al punto salvato`);
      card.append(a);
    }
    return card;
  };

  function renderSaved() {
    const { contents, words, sentences } = searchSavedAll(repo, q.value);
    results.replaceChildren();
    const total = contents.length + words.length + sentences.length;
    const any = repo.data.saves.some((s) => !s.deleted_at);
    if (!any) {
      const e = h('div', 'empty-state');
      e.append(
        h('h3', null, 'Ancora nulla di salvato'),
        h('p', null, 'Tocca una parola nel lettore e salvala: la ritroverai qui.'),
      );
      results.append(e);
      status.textContent = '';
      return;
    }
    for (const g of [
      group('Contenuti', contents, contentCard),
      group('Parole', words, savedCard),
      group('Frasi', sentences, savedCard),
    ])
      if (g) results.append(g);
    status.textContent = total
      ? `${total} ${total === 1 ? 'risultato' : 'risultati'}.`
      : 'Nessun risultato: prova con altre parole.';
  }
  q.addEventListener('input', renderSaved);
  doc.addEventListener('ih:library-changed', renderSaved);
  renderSaved();
  select(0);

  return { select, refresh: renderSaved, tab: () => SEARCH_TABS[active].id, ytApi };
}
