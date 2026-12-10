// Pannello Raccolte: Salvati (con ricerca e filtri), Bozze (modificabili e riordinabili), Cartelle.
// Logica in repo.js / query.js / drafts.js / collections.js; qui solo il DOM. Test e2e: tests/e2e/library.e2e.cjs.
import { searchSaved, facets, reopenHash } from './query.js';
import {
  addDraft,
  listDrafts,
  updateDraft,
  removeDraft,
  moveDraft,
  resolveDraft,
} from './drafts.js';
import {
  childrenOf,
  createCollection,
  renameCollection,
  moveCollection,
  deleteCollection,
  descendantsOf,
  getCollection,
  pathOf,
  addToCollection,
  removeFromCollection,
  moveItem,
  itemsOf,
  collectionsOf,
} from './collections.js';
import { occurrencesOf } from './repo.js';
import { formatTime } from '../media/subtitles.js';

const TYPE_LABELS = {
  video: 'Video',
  audio: 'Audio',
  music: 'Musica',
  news: 'Notizie',
  text: 'Testi',
  blog: 'Blog',
  other: 'Altro',
};
const KIND_LABELS = { word: 'Parole', sentence: 'Frasi' };
const TABS = [
  ['saved', 'Salvati'],
  ['drafts', 'Bozze'],
  ['folders', 'Cartelle'],
];

export function initLibrary({ doc, host, repo, say = () => {} }) {
  const state = {
    tab: 'saved',
    filters: { text: '', from: '', to: '', source: '', type: '', kind: '' },
    folder: null, // cartella aperta
    wordId: null, // scheda parola aperta (#parola/<id>)
    editing: null, // id bozza in modifica
    confirming: null, // id (bozza o cartella) in attesa di conferma
    message: '',
  };

  const h = (tag, cls, text, attrs = {}) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const button = (label, onClick, { cls = 'btn btn-secondary', key, aria } = {}) => {
    const b = h('button', cls, label, { type: 'button' });
    if (key) b.dataset.key = key;
    if (aria) b.setAttribute('aria-label', aria);
    b.addEventListener('click', onClick);
    return b;
  };
  const field = (label, control) => {
    const w = h('div', 'lib-field');
    const id = `lib-${Math.random().toString(36).slice(2, 8)}`;
    control.id = id;
    w.append(h('label', null, label, { for: id }), control);
    return w;
  };
  const input = (type, value, onInput, attrs = {}) => {
    const i = h('input', null, null, { type, ...attrs });
    i.value = value;
    i.addEventListener('input', () => onInput(i.value));
    return i;
  };
  const select = (options, value, onChange) => {
    const s = h('select');
    for (const [v, l] of options) {
      const o = h('option', null, l, { value: v });
      o.selected = v === value;
      s.append(o);
    }
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };
  const folderOptions = (exceptId = null) => {
    const out = [];
    const walk = (pid) => {
      for (const c of childrenOf(repo, pid)) {
        if (c.id === exceptId) continue;
        out.push([c.id, pathOf(repo, c.id).join(' › ')]);
        walk(c.id);
      }
    };
    walk(null);
    return out;
  };
  const emptyState = (title, text) => {
    const e = h('div', 'empty-state');
    e.append(h('h3', null, title), h('p', null, text));
    return e;
  };
  const announce = (msg) => {
    state.message = msg;
    say(msg);
  };

  host.replaceChildren();
  const root = h('div', 'lib');
  host.append(root);

  // ───────── Elementi condivisi ─────────
  function timeBadge(ms) {
    return ms == null ? null : h('span', 'timestamp', formatTime(ms));
  }

  function sourceLine(row) {
    const p = h('p', 'gloss lib-source');
    p.append(`${row.content?.title ?? 'Fonte sconosciuta'}`);
    const t = timeBadge(row.timestamp_ms);
    if (t) p.append(' · ', t);
    p.append(` · ${new Date(row.saved_at).toLocaleDateString('it-IT')}`);
    return p;
  }

  // ───────── Salvati ─────────
  function savedView() {
    const sec = h('section', 'lib-section', null, { 'aria-label': 'Parole e frasi salvate' });
    const f = state.filters;
    const fc = facets(repo);
    const bar = h('div', 'lib-filters');
    const q = input('search', f.text, (v) => (f.text = v), {
      placeholder: 'Cerca parola, pinyin, significato…',
    });
    q.dataset.key = 'q';
    q.addEventListener('input', () => renderList());
    bar.append(field('Cerca', q));
    const rerender = () => render('filters');
    bar.append(
      field(
        'Genere',
        select(
          [['', 'Parole e frasi'], ...Object.entries(KIND_LABELS)],
          f.kind,
          (v) => ((f.kind = v), renderList()),
        ),
      ),
      field(
        'Fonte',
        select(
          [['', 'Tutte le fonti'], ...fc.sources.map((s) => [s.key, s.title])],
          f.source,
          (v) => ((f.source = v), renderList()),
        ),
      ),
      field(
        'Tipologia',
        select(
          [['', 'Tutte'], ...fc.types.map((t) => [t, TYPE_LABELS[t] ?? t])],
          f.type,
          (v) => ((f.type = v), renderList()),
        ),
      ),
      field(
        'Dal',
        input('date', f.from, (v) => ((f.from = v), renderList())),
      ),
      field(
        'Al',
        input('date', f.to, (v) => ((f.to = v), renderList())),
      ),
      button(
        'Azzera filtri',
        () => {
          Object.assign(f, { text: '', from: '', to: '', source: '', type: '', kind: '' });
          rerender();
        },
        { key: 'reset' },
      ),
    );
    const count = h('p', 'gloss', '', { role: 'status', 'data-testid': 'saved-count' });
    const list = h('ul', 'lib-list', null, { 'data-testid': 'saved-list' });
    const empty = h('div', 'empty-state');

    function renderList() {
      const rows = searchSaved(repo, f);
      list.replaceChildren(...rows.map(savedRow));
      const total = repo.data.saves.filter((s) => !s.deleted_at).length;
      count.textContent = rows.length === 1 ? '1 risultato' : `${rows.length} risultati`;
      empty.replaceChildren();
      if (!rows.length) {
        empty.append(
          h('h3', null, total ? 'Nessun risultato' : 'Ancora nulla di salvato'),
          h(
            'p',
            null,
            total
              ? 'Cambia o azzera i filtri.'
              : 'Apri un contenuto, tocca una parola e scegli «Aggiungi a Hanzi» o «Salva la frase».',
          ),
        );
      }
      empty.hidden = rows.length > 0;
    }
    sec.append(bar, count, list, empty);
    renderList();
    return sec;
  }

  function savedRow(row) {
    const li = h('li', 'lib-card');
    li.dataset.kind = row.kind;
    const head = h('div', 'lib-card-head');
    if (row.kind === 'word') {
      const zh = h('a', 'hanzi', row.characters, {
        lang: 'zh-Hans',
        href: `#parola/${row.item_id}`,
        'aria-label': `${row.characters}: apri la scheda della parola`,
      });
      zh.dataset.go = `parola/${row.item_id}`;
      head.append(zh, h('span', 'pinyin', row.pinyin));
    } else {
      head.append(h('span', 'pill-static', 'Frase'));
    }
    li.append(head);
    if (row.meaning) li.append(h('p', 'gloss', row.meaning));
    const sentence = h('p', 'hanzi lib-sentence', row.sentence, { lang: 'zh-Hans' });
    li.append(sentence);
    if (row.translation) li.append(h('p', 'gloss', row.translation));
    li.append(sourceLine(row));
    if (row.kind === 'word' && row.contexts > 1)
      li.append(h('p', 'gloss', `${row.contexts} contesti salvati`));
    const actions = h('div', 'lib-actions');
    const hash = reopenHash(row);
    if (hash) {
      const a = h('a', 'btn btn-secondary', 'Riapri nel contenuto', { href: hash });
      a.dataset.go = hash.slice(1);
      a.setAttribute('aria-label', `Riapri nel contenuto: «${row.content.title}» al punto salvato`);
      actions.append(a);
    }
    const target = row.kind === 'word' ? ['word', row.item_id] : ['content', row.content?.id];
    const options = folderOptions();
    if (options.length && target[1]) {
      const inside = collectionsOf(repo, ...target).map((c) => c.id);
      const sel = select(
        [['', 'Aggiungi a una cartella…'], ...options.filter(([id]) => !inside.includes(id))],
        '',
        (v) => {
          if (!v) return;
          addToCollection(repo, v, ...target);
          announce(`Aggiunto a «${pathOf(repo, v).join(' › ')}».`);
          render();
        },
      );
      sel.setAttribute('aria-label', 'Aggiungi a una cartella');
      actions.append(sel);
    }
    li.append(actions);
    return li;
  }

  // ───────── Bozze ─────────
  function draftsView() {
    const sec = h('section', 'lib-section', null, { 'aria-label': 'Bozze' });
    let note = '';
    const area = h('textarea', null, null, { rows: '3', maxlength: '2000' });
    area.addEventListener('input', () => (note = area.value));
    const form = h('form', 'lib-form');
    form.append(
      field('Nuova nota', area),
      h('button', 'btn btn-primary', 'Aggiungi alle bozze', { type: 'submit' }),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        addDraft(repo, { kind: 'note', text: note });
        announce('Nota aggiunta alle bozze.');
        render('note');
      } catch (err) {
        announce(err.message);
        render('note');
      }
    });
    area.dataset.key = 'note';
    const list = h('ol', 'lib-list', null, { 'data-testid': 'draft-list' });
    const drafts = listDrafts(repo).map((d) => resolveDraft(repo, d));
    drafts.forEach((d, i) => list.append(draftRow(d, i, drafts.length)));
    sec.append(form, list);
    if (!drafts.length)
      sec.append(
        emptyState(
          'Nessuna bozza',
          'Qui puoi raccogliere parole, frasi e note da sistemare più tardi.',
        ),
      );
    return sec;
  }

  function draftRow(d, i, n) {
    const li = h('li', 'lib-card');
    li.dataset.kind = d.kind;
    const label = { word: 'Parola', sentence: 'Frase', note: 'Nota' }[d.kind];
    li.append(h('span', 'pill-static', label));
    if (d.kind === 'word' && d.item) {
      const head = h('div', 'lib-card-head');
      head.append(
        h('span', 'hanzi', d.item.characters, { lang: 'zh-Hans' }),
        h('span', 'pinyin', d.item.pinyin),
      );
      li.append(head);
      if (d.item.meaning) li.append(h('p', 'gloss', d.item.meaning));
    }
    if (state.editing === d.id) {
      const area = h('textarea', null, null, { rows: '3', maxlength: '2000' });
      area.value = d.text ?? '';
      area.dataset.key = `edit-${d.id}`;
      li.append(field('Modifica testo', area));
      const row = h('div', 'lib-actions');
      row.append(
        button(
          'Salva',
          () => {
            try {
              updateDraft(repo, d.id, area.value);
              state.editing = null;
              announce('Bozza aggiornata.');
              render(`draft-${d.id}-edit`);
            } catch (err) {
              announce(err.message);
              render(`edit-${d.id}`);
            }
          },
          { cls: 'btn btn-primary' },
        ),
        button('Annulla', () => {
          state.editing = null;
          render(`draft-${d.id}-edit`);
        }),
      );
      li.append(row);
      return li;
    }
    if (d.text)
      li.append(h('p', d.kind === 'sentence' ? 'hanzi lib-sentence' : 'lib-note', d.text));
    if (d.content) li.append(h('p', 'gloss lib-source', `Da: ${d.content.title}`));
    const actions = h('div', 'lib-actions');
    const name = d.text ? `«${d.text.slice(0, 24)}»` : `«${d.item?.characters ?? 'bozza'}»`;
    if (d.kind !== 'word')
      actions.append(
        button('Modifica', () => ((state.editing = d.id), render(`edit-${d.id}`)), {
          key: `draft-${d.id}-edit`,
          aria: `Modifica ${name}`,
        }),
      );
    actions.append(
      button(
        'Su',
        () => {
          moveDraft(repo, d.id, -1);
          announce(`Spostata alla posizione ${i}.`);
          render(`draft-${d.id}-up`);
        },
        { key: `draft-${d.id}-up`, aria: `Sposta ${name} su` },
      ),
      button(
        'Giù',
        () => {
          moveDraft(repo, d.id, 1);
          announce(`Spostata alla posizione ${i + 2}.`);
          render(`draft-${d.id}-down`);
        },
        { key: `draft-${d.id}-down`, aria: `Sposta ${name} giù` },
      ),
    );
    actions.querySelectorAll('button').forEach((b) => {
      if (b.textContent === 'Su') b.disabled = i === 0;
      if (b.textContent === 'Giù') b.disabled = i === n - 1;
    });
    if (state.confirming === d.id) {
      actions.append(
        button(
          'Conferma: elimina',
          () => {
            removeDraft(repo, d.id);
            state.confirming = null;
            announce('Bozza eliminata.');
            render('note');
          },
          { cls: 'btn btn-primary', key: `draft-${d.id}-del` },
        ),
        button('Annulla', () => ((state.confirming = null), render(`draft-${d.id}-del`))),
      );
    } else {
      actions.append(
        button('Elimina', () => ((state.confirming = d.id), render(`draft-${d.id}-del`)), {
          key: `draft-${d.id}-del`,
          aria: `Elimina ${name}`,
        }),
      );
    }
    li.append(actions);
    return li;
  }

  // ───────── Cartelle ─────────
  function foldersView() {
    const sec = h('section', 'lib-section', null, { 'aria-label': 'Cartelle' });
    if (state.folder && !getCollection(repo, state.folder)) state.folder = null;
    if (state.folder) {
      sec.append(folderDetail(state.folder));
      return sec;
    }

    let name = '';
    let parent = '';
    const form = h('form', 'lib-form');
    const nameInput = input('text', '', (v) => (name = v), {
      maxlength: '60',
      autocomplete: 'off',
    });
    nameInput.dataset.key = 'folder-name';
    form.append(
      field('Nome della nuova cartella', nameInput),
      field(
        'Dentro',
        select([['', 'Livello principale'], ...folderOptions()], '', (v) => (parent = v)),
      ),
      h('button', 'btn btn-primary', 'Crea cartella', { type: 'submit' }),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        createCollection(repo, name, parent || null);
        announce(`Cartella «${name.trim()}» creata.`);
        render('folder-name');
      } catch (err) {
        announce(err.message);
        render('folder-name');
      }
    });
    const tree = h('ul', 'lib-list', null, { 'data-testid': 'folder-list' });
    const walk = (pid, depth) => {
      for (const c of childrenOf(repo, pid)) {
        const li = h('li', 'lib-card lib-folder');
        li.style.setProperty('--depth', String(depth));
        const n = itemsOf(repo, c.id).length;
        const open = button(`${c.name}`, () => ((state.folder = c.id), render('back')), {
          cls: 'btn btn-secondary',
          key: `folder-${c.id}`,
          aria: `Apri la cartella ${pathOf(repo, c.id).join(' › ')}, ${n} elementi`,
        });
        li.append(open, h('span', 'gloss', n === 1 ? '1 elemento' : `${n} elementi`));
        tree.append(li);
        walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    sec.append(form, tree);
    if (!tree.children.length)
      sec.append(
        emptyState(
          'Nessuna cartella',
          'Crea una cartella per raggruppare contenuti e parole salvate.',
        ),
      );
    return sec;
  }

  function folderDetail(id) {
    const c = getCollection(repo, id);
    const box = h('div', 'lib-detail');
    box.append(
      button('‹ Tutte le cartelle', () => ((state.folder = null), render('folder-name')), {
        key: 'back',
      }),
      h('h3', 'title', pathOf(repo, id).join(' › '), { 'data-testid': 'folder-title' }),
    );
    let newName = c.name;
    const renameForm = h('form', 'lib-form');
    const ni = input('text', c.name, (v) => (newName = v), { maxlength: '60' });
    renameForm.append(
      field('Rinomina', ni),
      h('button', 'btn btn-secondary', 'Rinomina', { type: 'submit' }),
    );
    renameForm.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        renameCollection(repo, id, newName);
        announce('Cartella rinominata.');
      } catch (err) {
        announce(err.message);
      }
      render('back');
    });
    const blocked = new Set([id, ...descendantsOf(repo, id).map((d) => d.id)]);
    const moveOptions = [
      ['', 'Livello principale'],
      ...folderOptions().filter(([v]) => !blocked.has(v)),
    ];
    const moveSel = select(moveOptions, c.parent_id ?? '', (v) => {
      try {
        moveCollection(repo, id, v || null);
        announce('Cartella spostata.');
      } catch (err) {
        announce(err.message);
      }
      render('back');
    });
    box.append(renameForm, field('Sposta in', moveSel));
    const del =
      state.confirming === id
        ? [
            button(
              'Conferma: elimina la cartella',
              () => {
                deleteCollection(repo, id);
                state.folder = null;
                state.confirming = null;
                announce('Cartella eliminata. Contenuti e parole restano salvati.');
                render('folder-name');
              },
              { cls: 'btn btn-primary', key: 'folder-del' },
            ),
            button('Annulla', () => ((state.confirming = null), render('folder-del'))),
          ]
        : [
            button('Elimina cartella', () => ((state.confirming = id), render('folder-del')), {
              key: 'folder-del',
            }),
          ];
    const delRow = h('div', 'lib-actions');
    delRow.append(...del);
    box.append(delRow);

    const list = h('ul', 'lib-list', null, { 'data-testid': 'folder-items' });
    const targets = folderOptions().filter(([v]) => v !== id);
    for (const it of itemsOf(repo, id)) {
      const li = h('li', 'lib-card');
      let title;
      if (it.kind === 'word') {
        const w = repo.data.lexical_items.find((x) => x.id === it.id);
        if (!w) continue;
        title = `${w.characters} ${w.pinyin}`;
        const head = h('div', 'lib-card-head');
        head.append(
          h('span', 'hanzi', w.characters, { lang: 'zh-Hans' }),
          h('span', 'pinyin', w.pinyin),
        );
        li.append(head);
        if (w.meaning) li.append(h('p', 'gloss', w.meaning));
      } else {
        const ct = repo.data.contents.find((x) => x.id === it.id);
        if (!ct) continue;
        title = ct.title;
        li.append(
          h('p', 'lib-note', ct.title),
          h('span', 'pill-static', TYPE_LABELS[ct.type] ?? ct.type),
        );
      }
      const actions = h('div', 'lib-actions');
      if (targets.length) {
        const mv = select([['', 'Sposta in…'], ...targets], '', (v) => {
          if (!v) return;
          moveItem(repo, it.kind, it.id, id, v);
          announce(`Spostato in «${pathOf(repo, v).join(' › ')}».`);
          render('back');
        });
        mv.setAttribute('aria-label', `Sposta ${title} in un'altra cartella`);
        actions.append(mv);
      }
      actions.append(
        button(
          'Rimuovi',
          () => {
            removeFromCollection(repo, id, it.kind, it.id);
            announce('Rimosso dalla cartella (resta tra i salvati).');
            render('back');
          },
          { aria: `Rimuovi ${title} dalla cartella` },
        ),
      );
      li.append(actions);
      list.append(li);
    }
    box.append(list);
    if (!list.children.length)
      box.append(emptyState('Cartella vuota', 'Aggiungi parole e contenuti dalla scheda Salvati.'));
    return box;
  }

  // ───────── Struttura ─────────
  // ───────── Scheda parola ─────────
  function wordView(id) {
    const sec = h('section', 'lib-section lib-word', null, { 'aria-label': 'Scheda della parola' });
    const back = h('a', 'btn btn-secondary', '‹ Raccolte', { href: '#raccolte' });
    back.dataset.go = 'raccolte';
    sec.append(back);
    const item = repo.data.lexical_items.find((i) => i.id === id && !i.deleted_at);
    if (!item) {
      sec.append(
        emptyState(
          'Parola non trovata',
          'Questa parola non è nell’archivio di questo dispositivo: se l’hai salvata altrove, sincronizza dalle Impostazioni.',
        ),
      );
      return sec;
    }
    const head = h('div', 'lib-card-head');
    head.append(
      h('h2', 'hanzi', item.characters, { lang: 'zh-Hans', tabindex: '-1', 'data-key': 'word' }),
      h('span', 'pinyin', item.pinyin),
    );
    sec.append(head);
    if (item.meaning) sec.append(h('p', 'gloss', item.meaning));
    const occ = occurrencesOf(repo, item.id).sort((a, b) => b.created_at - a.created_at);
    sec.append(h('h3', 'title', occ.length === 1 ? '1 contesto' : `${occ.length} contesti`));
    const list = h('ol', 'lib-list', null, { 'data-testid': 'word-contexts' });
    for (const o of occ) {
      const li = h('li', 'lib-card');
      li.append(h('p', 'hanzi lib-sentence', o.sentence, { lang: 'zh-Hans' }));
      if (o.context) li.append(h('p', 'gloss', o.context));
      const c = repo.data.contents.find((x) => x.id === o.content_id);
      const src = h('p', 'gloss lib-source');
      src.append(c?.title ?? 'Fonte sconosciuta');
      const t = timeBadge(o.timestamp_ms);
      if (t) src.append(' · ', t);
      li.append(src);
      const hash = c?.source_key
        ? `#leggi/${c.source_key}${o.timestamp_ms != null ? `@${o.timestamp_ms}` : ''}`
        : null;
      if (hash && /^#leggi\/[A-Za-z0-9_-]{1,64}(@\d{1,9})?$/.test(hash)) {
        const a = h('a', 'btn btn-secondary', 'Riapri nel contenuto', { href: hash });
        a.dataset.go = hash.slice(1);
        a.setAttribute('aria-label', `Riapri nel contenuto: «${c.title}» al punto salvato`);
        li.append(a);
      }
      list.append(li);
    }
    sec.append(list);
    if (!occ.length) sec.append(h('p', 'gloss', 'Nessun contesto salvato per questa parola.'));
    const folders = collectionsOf(repo, 'word', item.id);
    if (folders.length) {
      sec.append(h('h3', 'title', 'Cartelle'));
      const ul = h('ul', 'lib-list');
      for (const c of folders) ul.append(h('li', null, pathOf(repo, c.id).join(' › ')));
      sec.append(ul);
    }
    if (item.legacy_card_id || item.legacy_dict_id)
      sec.append(h('p', 'gloss', 'Presente anche in Hanzi SRS.'));
    return sec;
  }

  function render(focusKey) {
    const tabs = h('div', 'lib-tabs', null, {
      role: 'group',
      'aria-label': 'Sezioni delle raccolte',
    });
    for (const [id, label] of TABS) {
      const b = button(
        label,
        () => {
          state.tab = id;
          state.editing = null;
          state.confirming = null;
          render(`tab-${id}`);
        },
        { cls: 'pill', key: `tab-${id}` },
      );
      b.setAttribute('aria-pressed', String(state.tab === id));
      tabs.append(b);
    }
    if (state.wordId) {
      root.replaceChildren(wordView(state.wordId));
      return;
    }
    const body =
      state.tab === 'saved' ? savedView() : state.tab === 'drafts' ? draftsView() : foldersView();
    const live = h('p', 'gloss lib-live', state.message, { role: 'status' });
    root.replaceChildren(tabs, live, body);
    if (focusKey) {
      const target = root.querySelector(`[data-key="${focusKey}"]`);
      target?.focus({ preventScroll: true });
    }
  }

  // Aggiunta alle bozze da qualsiasi punto dell'app (lettore, feed, scorciatoie).
  doc.addEventListener('ih:add-draft', (e) => {
    const { announce: say2, ...input } = e.detail ?? {};
    let msg;
    try {
      const { duplicate } = addDraft(repo, input);
      msg = duplicate ? 'Già nelle bozze.' : 'Aggiunto alle bozze.';
    } catch (err) {
      msg = err.message;
    }
    state.message = msg;
    say(msg);
    say2?.(msg);
    render();
  });
  doc.addEventListener('ih:library-changed', () => render());

  render();
  return {
    render,
    show(tab) {
      state.tab = tab;
      state.wordId = null;
      render();
    },
    wordId: () => state.wordId,
    /** Apre (id) o chiude (null) la scheda di una parola. */
    showWord(id) {
      if (state.wordId === id) return;
      state.wordId = id;
      render(id ? 'word' : undefined);
    },
  };
}
