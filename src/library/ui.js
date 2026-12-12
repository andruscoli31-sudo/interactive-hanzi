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
import { coverOf, pinCount, pinsOf, movePin, moveFolder } from './pins.js';
import {
  wordDrafts,
  sendDrafts,
  buildAiPrompt,
  applyAnswer,
  setField,
  fieldsOf,
  sentAt,
  draftStatus,
} from './send.js';
import { loadLexicon } from '../lexicon/service.js';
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
const DATE_TIME = new Intl.DateTimeFormat('it-IT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
/** Data e ora di una bozza, sempre visibili (giorno/mese/anno e ora). */
export const formatDraftDate = (ms) => (ms ? DATE_TIME.format(new Date(Number(ms))) : '');
const KIND_LABELS = { word: 'Parole', sentence: 'Frasi' };
const TABS = [
  ['saved', 'Salvati'],
  ['drafts', 'Bozze'],
  ['folders', 'Cartelle'],
];

// Stato di una bozza di parola rispetto a Hanzi (il colore non basta: c'è sempre il testo).
const STATUS_LABEL = {
  not_sent: 'Non inviata',
  to_sync: 'Inviata · da sincronizzare',
  synced: 'Sincronizzata con Hanzi',
};

/** @param sync servizio di sincronizzazione ({status, run, isSynced}); assente = sempre «da sincronizzare» */
export function initLibrary({
  doc,
  host,
  repo,
  say = () => {},
  sync = null,
  imageOf = () => null, // copertina di un contenuto (url o null): le immagini stanno nelle card del Feed
  openHrefOf = () => null, // rotta con cui riaprire un contenuto nell'app (o null)
}) {
  const state = {
    tab: 'saved',
    filters: { text: '', from: '', to: '', source: '', type: '', kind: '' },
    folder: null, // cartella aperta
    reorder: false, // griglia: mostra «Prima/Dopo» su ogni cartella
    wordId: null, // scheda parola aperta (#parola/<id>)
    editing: null, // id bozza in modifica
    confirming: null, // id (bozza o cartella) in attesa di conferma
    selected: new Set(), // bozze di parola scelte per «Invia a Hanzi» / «Copia per IA»
    aiPrompt: '', // ultimo testo di «Copia per IA» (resta visibile per copiarlo a mano)
    pasteOpen: false,
    pasteText: '',
    pasteError: '',
    fieldsOpen: null, // id bozza di cui si modificano i campi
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
  // Cartelle e pin cambiano anche ciò che mostra il Feed («In n cartelle») e vanno sincronizzati: lo si dice al resto dell'app.
  const changed = () => doc.dispatchEvent(new CustomEvent('ih:library-changed'));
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
    sec.append(
      h(
        'p',
        'gloss',
        'Salvati: parole e frasi che hai scelto di tenere mentre leggevi, con la fonte. Le bozze sono un’altra cosa: appunti ancora da sistemare (scheda «Bozze»).',
        { 'data-testid': 'saved-intro' },
      ),
      bar,
      count,
      list,
      empty,
    );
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
          changed();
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
    sec.append(
      h(
        'p',
        'gloss',
        'Bozze: appunti da sistemare, non ancora salvati. Una bozza di parola si può inviare a Hanzi: parte dal dispositivo e arriva in Hanzi solo dopo la sincronizzazione.',
        { 'data-testid': 'drafts-intro' },
      ),
      form,
      hanziBar(),
      list,
    );
    if (!drafts.length)
      sec.append(
        emptyState(
          'Nessuna bozza',
          'Qui puoi raccogliere parole, frasi e note da sistemare più tardi.',
        ),
      );
    return sec;
  }

  // ───────── Bozze verso Hanzi (FASE 5): invio, «Copia per IA», «Incolla risposta» ─────────
  const dictNow = async () => (await loadLexicon().catch(() => null))?.dict ?? null;
  /** Parole su cui agiscono i pulsanti: quelle scelte, altrimenti tutte le bozze di parola. */
  const targetDrafts = () => {
    const words = wordDrafts(repo);
    const chosen = words.filter((d) => state.selected.has(d.id));
    return chosen.length ? chosen : words;
  };
  async function copyText(text) {
    try {
      await doc.defaultView.navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false; // il testo resta visibile nella casella per copiarlo a mano
    }
  }
  const plural = (n, one, many) => (n === 1 ? one : many);
  /** Invia le bozze (resta tutto sul dispositivo) e prova subito a sincronizzare: l'utente vede cosa è successo davvero. */
  async function sendNow(ids) {
    const sum = sendDrafts(repo, ids, await dictNow());
    const parts = [];
    if (sum.sent) parts.push(`${sum.sent} ${plural(sum.sent, 'inviata', 'inviate')} a Hanzi`);
    if (sum.already)
      parts.push(`${sum.already} ${plural(sum.already, 'già inviata', 'già inviate')}`);
    if (sum.skipped)
      parts.push(`${sum.skipped} non ${sum.skipped === 1 ? 'è una parola' : 'sono parole'}`);
    let text = `${parts.join(', ') || 'Niente da inviare'}.`;
    if (sum.sent || sum.already) text += ` ${await syncNote()}`;
    announce(text);
    render('hz-send');
  }
  /** Prova a sincronizzare e dice com'è andata: Hanzi vede le parole solo dopo un giro riuscito. */
  async function syncNote() {
    const st = sync?.status();
    if (!sync || !st?.configured)
      return 'Per vederle in Hanzi serve la sincronizzazione: inserisci la chiave pubblica in Impostazioni › Account e sincronizzazione.';
    if (!st.signedIn)
      return 'Per vederle in Hanzi accedi all’account in Impostazioni › Account e sincronizzazione: restano «Da sincronizzare».';
    const res = await sync.run();
    const err = res?.errors?.[0];
    if (!err)
      return 'Sincronizzazione riuscita: ora sono nel database e Hanzi le legge alla sua prossima sincronizzazione.';
    return `La sincronizzazione non è riuscita: ${sync.status().lastReason || err} Le bozze restano «Inviata · da sincronizzare», non è andato perso nulla: usa «Sincronizza ora» per riprovare.`;
  }
  const statusOf = (d) =>
    draftStatus(repo, d, (table, row) => (sync ? sync.isSynced(table, row) : false));
  function hanziBar() {
    const words = wordDrafts(repo);
    const bar = h('div', 'lib-hanzi', null, { 'data-testid': 'hanzi-bar' });
    if (!words.length) return bar;
    bar.append(
      h(
        'p',
        'gloss',
        'Le parole arrivano in Hanzi come bozze, ma solo dopo la sincronizzazione. La traduzione in italiano la porti tu: «Copia per IA», incolla in un’IA e poi «Incolla risposta». L’app non invia nulla a servizi esterni.',
      ),
    );
    const actions = h('div', 'lib-actions');
    const n = words.filter((d) => state.selected.has(d.id)).length;
    actions.append(
      button(
        n ? `Invia a Hanzi (${n})` : 'Invia a Hanzi (tutte)',
        () => sendNow(targetDrafts().map((d) => d.id)),
        { cls: 'btn btn-primary', key: 'hz-send' },
      ),
      button(
        'Copia per IA',
        async () => {
          state.aiPrompt = buildAiPrompt(repo, targetDrafts(), await dictNow());
          const ok = await copyText(state.aiPrompt);
          announce(
            ok
              ? 'Testo copiato: incollalo nella tua IA.'
              : 'Seleziona il testo qui sotto e copialo.',
          );
          render('hz-copy');
        },
        { key: 'hz-copy' },
      ),
      button(
        state.pasteOpen ? 'Chiudi «Incolla risposta»' : 'Incolla risposta',
        () => {
          state.pasteOpen = !state.pasteOpen;
          state.pasteError = '';
          render('hz-paste');
        },
        { key: 'hz-paste' },
      ),
      button(
        n === words.length ? 'Deseleziona tutte' : 'Seleziona tutte',
        () => {
          if (n === words.length) state.selected.clear();
          else words.forEach((d) => state.selected.add(d.id));
          render('hz-all');
        },
        { key: 'hz-all' },
      ),
    );
    if (words.some((d) => statusOf(d) === 'to_sync'))
      actions.append(
        button(
          'Sincronizza ora',
          async () => {
            announce(await syncNote());
            render('hz-sync');
          },
          { key: 'hz-sync' },
        ),
      );
    bar.append(actions);
    if (state.aiPrompt) {
      const area = h('textarea', null, null, {
        rows: '6',
        readonly: '',
        'data-testid': 'ai-prompt',
      });
      area.value = state.aiPrompt;
      bar.append(field('Testo per l’IA', area));
    }
    if (state.pasteOpen) {
      const area = h('textarea', null, null, {
        rows: '8',
        'data-testid': 'ai-answer',
        placeholder: '### 银行\npinyin: yínháng\nitaliano: banca\nesempio: …\ntag: …\ncategoria: …',
      });
      area.value = state.pasteText;
      area.addEventListener('input', () => (state.pasteText = area.value));
      const go = button(
        'Applica risposta',
        () => {
          const res = applyAnswer(repo, targetDrafts(), state.pasteText);
          if (!res.ok) {
            state.pasteError = res.error;
            announce(res.error);
            render('hz-apply');
            return;
          }
          state.pasteError = '';
          state.pasteText = '';
          state.pasteOpen = false;
          announce(`Risposta applicata a ${res.applied} parole.`);
          render('hz-paste');
        },
        { cls: 'btn btn-primary', key: 'hz-apply' },
      );
      bar.append(field('Risposta dell’IA', area), go);
      if (state.pasteError)
        bar.append(
          h('p', 'feed-error', state.pasteError, { role: 'alert', 'data-testid': 'ai-error' }),
        );
    }
    return bar;
  }

  /** Campi di una bozza di parola: italiano, esempio, tag, categoria (e inglese provvisorio, distinto). */
  function hanziFields(d) {
    const f = fieldsOf(d);
    const box = h('dl', 'lib-fields', null, { 'data-testid': 'draft-fields' });
    const row = (label, value, attrs = {}) => {
      if (!value || (Array.isArray(value) && !value.length)) return;
      box.append(
        h('dt', 'timestamp', label),
        h(
          'dd',
          attrs.lang ? 'hanzi' : null,
          Array.isArray(value) ? value.join(', ') : value,
          attrs,
        ),
      );
    };
    row('Italiano', f.it);
    if (!f.it && f.enProv) row('Inglese (provvisorio)', f.enProv);
    row('Esempio', f.ex, { lang: 'zh-Hans' });
    row('Tag', f.tags);
    row('Categoria', f.cat);
    return box;
  }
  function fieldsForm(d) {
    const f = fieldsOf(d);
    const form = h('form', 'lib-form', null, { 'data-testid': 'draft-fields-form' });
    const inputs = {};
    for (const [key, label, value] of [
      ['it', 'Italiano', f.it ?? ''],
      ['ex', 'Esempio', f.ex ?? ''],
      ['tags', 'Tag (separati da virgola)', (f.tags ?? []).join(', ')],
      ['cat', 'Categoria', f.cat ?? ''],
    ]) {
      const i = input('text', value, () => {});
      i.dataset.field = key;
      inputs[key] = i;
      form.append(field(label, i));
    }
    form.append(
      h('button', 'btn btn-primary', 'Salva i campi', { type: 'submit' }),
      button('Annulla', () => ((state.fieldsOpen = null), render(`draft-${d.id}-fields`))),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      for (const [k, i] of Object.entries(inputs)) setField(repo, d.id, k, i.value);
      state.fieldsOpen = null;
      announce('Campi aggiornati.');
      render(`draft-${d.id}-fields`);
    });
    return form;
  }

  function draftRow(d, i, n) {
    const li = h('li', 'lib-card');
    li.dataset.kind = d.kind;
    const label = { word: 'Parola', sentence: 'Frase', note: 'Nota' }[d.kind];
    li.append(h('span', 'pill-static', label));
    if (d.kind === 'word' && d.item) {
      const sel = h('input', null, null, {
        type: 'checkbox',
        'aria-label': `Scegli «${d.item.characters}» per l’invio a Hanzi`,
        'data-select': d.id,
      });
      sel.checked = state.selected.has(d.id);
      sel.addEventListener('change', () => {
        if (sel.checked) state.selected.add(d.id);
        else state.selected.delete(d.id);
        render(`draft-${d.id}-sel`);
      });
      sel.dataset.key = `draft-${d.id}-sel`;
      li.append(sel);
    }
    const when = h('p', 'timestamp lib-date', null, { 'data-testid': 'draft-date' });
    when.append(
      'Creata il ',
      h('time', null, formatDraftDate(d.created_at), {
        datetime: new Date(Number(d.created_at)).toISOString(),
      }),
    );
    if (d.kind === 'word' && d.item) {
      const status = statusOf(d);
      when.append(
        ' · ',
        h(
          'span',
          'tag',
          sentAt(d)
            ? `${STATUS_LABEL[status]} · inviata il ${formatDraftDate(sentAt(d))}`
            : STATUS_LABEL.not_sent,
          { 'data-status': status, ...(sentAt(d) ? { 'data-sent': '' } : {}) },
        ),
      );
    }
    li.append(when);
    if (d.kind === 'word' && d.item) {
      const head = h('div', 'lib-card-head');
      head.append(
        h('span', 'hanzi', d.item.characters, { lang: 'zh-Hans' }),
        h('span', 'pinyin', d.item.pinyin),
      );
      li.append(head);
      if (d.item.meaning) li.append(h('p', 'gloss', d.item.meaning));
      li.append(hanziFields(d));
      if (state.fieldsOpen === d.id) li.append(fieldsForm(d));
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
    if (d.kind === 'word') {
      actions.append(
        button('Invia a Hanzi', () => sendNow([d.id]), {
          key: `draft-${d.id}-send`,
          aria: `Invia a Hanzi ${name}`,
        }),
        button('Campi', () => ((state.fieldsOpen = d.id), render(`draft-${d.id}-fields`)), {
          key: `draft-${d.id}-fields`,
          aria: `Modifica i campi di ${name}`,
        }),
      );
    }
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
  const pinsLabel = (n) => (n === 1 ? '1 pin' : `${n} pin`);
  /** Copertina: prima immagine tra i pin; senza immagini il segnaposto della tipologia del primo pin (cartella vuota: neutro). */
  function coverEl(folderId) {
    const cover = coverOf(repo, folderId, imageOf);
    const box = h('div', `feed-thumb thumb--${cover.type ?? 'other'} ratio--wide pin-cover`, null, {
      'aria-hidden': 'true',
    });
    const placeholder = () =>
      box.insertAdjacentHTML(
        'afterbegin',
        '<svg class="icon icon--stage"><use href="src/design/icons.svg#folder" /></svg>',
      );
    if (cover.url) {
      const img = h('img', null, null, { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', () => {
        img.remove();
        placeholder();
      });
      img.src = cover.url;
      box.append(img);
    } else placeholder();
    return box;
  }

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
    sec.append(form);
    const roots = childrenOf(repo, null);
    if (roots.length > 1) {
      const bar = h('div', 'lib-actions');
      const rb = button(
        state.reorder ? 'Fatto' : 'Riordina',
        () => ((state.reorder = !state.reorder), render('reorder')),
        { key: 'reorder' },
      );
      rb.setAttribute('aria-pressed', String(state.reorder));
      bar.append(rb);
      sec.append(bar);
    }
    // Griglia: le cartelle del livello principale, ciascuna con la sua copertina (le sottocartelle si aprono dentro la cartella).
    const grid = h('ul', 'pin-grid', null, { 'data-testid': 'folder-list' });
    roots.forEach((c, i) => {
      const li = h('li', 'pin-folder');
      const n = pinCount(repo, c.id);
      const words = repo.data.collection_lexical_items.filter(
        (r) => r.collection_id === c.id,
      ).length;
      const subs = childrenOf(repo, c.id).length;
      const extra = [
        subs ? (subs === 1 ? '1 sottocartella' : `${subs} sottocartelle`) : '',
        words ? (words === 1 ? '1 parola' : `${words} parole`) : '',
      ].filter(Boolean);
      const open = h('button', 'pin-folder-open', null, { type: 'button' });
      open.dataset.key = `folder-${c.id}`;
      open.append(
        coverEl(c.id),
        h('span', 'pin-folder-name', c.name),
        h('span', 'timestamp', [pinsLabel(n), ...extra].join(' · ')),
      );
      open.addEventListener('click', () => ((state.folder = c.id), render('back')));
      li.append(open);
      if (state.reorder) {
        const row = h('div', 'lib-actions');
        const move = (dir) => {
          moveFolder(repo, c.id, dir);
          announce(`«${c.name}» spostata ${dir === 'up' ? 'prima' : 'dopo'}.`);
          const ni = i + (dir === 'up' ? -1 : 1);
          const stillCan = dir === 'up' ? ni > 0 : ni < roots.length - 1;
          render(
            `${stillCan ? (dir === 'up' ? 'fup' : 'fdn') : dir === 'up' ? 'fdn' : 'fup'}-${c.id}`,
          );
        };
        const up = button('Prima', () => move('up'), {
          key: `fup-${c.id}`,
          aria: `Sposta la cartella ${c.name} prima`,
        });
        const dn = button('Dopo', () => move('down'), {
          key: `fdn-${c.id}`,
          aria: `Sposta la cartella ${c.name} dopo`,
        });
        up.disabled = i === 0;
        dn.disabled = i === roots.length - 1;
        row.append(up, dn);
        li.append(row);
      }
      grid.append(li);
    });
    sec.append(grid);
    if (!roots.length)
      sec.append(
        emptyState(
          'Nessuna cartella',
          'Crea una cartella qui sopra, oppure tieni premuta una card del Feed (o usa il pulsante «Salva in una cartella») per fissarla.',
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
                changed();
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

    const subs = childrenOf(repo, id);
    if (subs.length) {
      box.append(h('h4', 'title', 'Sottocartelle'));
      const subList = h('ul', 'pin-grid', null, { 'data-testid': 'subfolders' });
      for (const sf of subs) {
        const li = h('li', 'pin-folder');
        const n = pinCount(repo, sf.id);
        const open = h('button', 'pin-folder-open', null, { type: 'button' });
        open.dataset.key = `folder-${sf.id}`;
        open.append(
          coverEl(sf.id),
          h('span', 'pin-folder-name', sf.name),
          h('span', 'timestamp', pinsLabel(n)),
        );
        open.addEventListener('click', () => ((state.folder = sf.id), render('back')));
        li.append(open);
        subList.append(li);
      }
      box.append(subList);
    }

    const targets = folderOptions().filter(([v]) => v !== id);
    const moveSelect = (kind, itemId, title) => {
      if (!targets.length) return null;
      const mv = select([['', 'Sposta in…'], ...targets], '', (v) => {
        if (!v) return;
        moveItem(repo, kind, itemId, id, v);
        changed();
        announce(`Spostato in «${pathOf(repo, v).join(' › ')}».`);
        render('back');
      });
      mv.setAttribute('aria-label', `Sposta ${title} in un'altra cartella`);
      return mv;
    };
    const pinList = pinsOf(repo, id);
    const wordRows = itemsOf(repo, id).filter((it) => it.kind === 'word');
    box.append(h('h4', 'title', pinsLabel(pinList.length)));
    const list = h('ul', 'lib-list', null, { 'data-testid': 'folder-items' });
    pinList.forEach(({ content: ct }, i) => {
      const li = h('li', 'lib-card');
      li.dataset.pinId = ct.id;
      li.append(
        h('p', 'lib-note', ct.title),
        h('span', 'pill-static', TYPE_LABELS[ct.type] ?? ct.type),
      );
      const actions = h('div', 'lib-actions');
      const href = openHrefOf(ct);
      if (href) {
        const a = h('a', 'btn btn-secondary', 'Apri', { href });
        a.dataset.go = href.slice(1);
        a.setAttribute('aria-label', `Apri ${ct.title}`);
        actions.append(a);
      } else if (/^https?:\/\//i.test(ct.url ?? '')) {
        actions.append(
          h('a', 'btn btn-secondary', 'Apri sul sito', {
            href: ct.url,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': `Apri sul sito: ${ct.title} (si apre in una nuova scheda)`,
          }),
        );
      }
      const move = (dir) => {
        movePin(repo, id, ct.id, dir);
        announce(`«${ct.title}» spostato ${dir === 'up' ? 'prima' : 'dopo'}.`);
        const ni = i + (dir === 'up' ? -1 : 1);
        const stillCan = dir === 'up' ? ni > 0 : ni < pinList.length - 1;
        render(
          `${stillCan ? (dir === 'up' ? 'pup' : 'pdn') : dir === 'up' ? 'pdn' : 'pup'}-${ct.id}`,
        );
      };
      const up = button('Su', () => move('up'), {
        key: `pup-${ct.id}`,
        aria: `Sposta ${ct.title} su`,
      });
      const dn = button('Giù', () => move('down'), {
        key: `pdn-${ct.id}`,
        aria: `Sposta ${ct.title} giù`,
      });
      up.disabled = i === 0;
      dn.disabled = i === pinList.length - 1;
      actions.append(up, dn);
      const mv = moveSelect('content', ct.id, ct.title);
      if (mv) actions.append(mv);
      actions.append(
        button(
          'Rimuovi',
          () => {
            removeFromCollection(repo, id, 'content', ct.id);
            changed();
            announce('Rimosso dalla cartella (il contenuto non viene eliminato).');
            render('back');
          },
          { aria: `Rimuovi ${ct.title} dalla cartella` },
        ),
      );
      li.append(actions);
      list.append(li);
    });
    for (const it of wordRows) {
      const w = repo.data.lexical_items.find((x) => x.id === it.id);
      if (!w) continue;
      const li = h('li', 'lib-card');
      const head = h('div', 'lib-card-head');
      head.append(
        h('span', 'hanzi', w.characters, { lang: 'zh-Hans' }),
        h('span', 'pinyin', w.pinyin),
      );
      li.append(head);
      if (w.meaning) li.append(h('p', 'gloss', w.meaning));
      const actions = h('div', 'lib-actions');
      const mv = moveSelect('word', it.id, `${w.characters} ${w.pinyin}`);
      if (mv) actions.append(mv);
      actions.append(
        button(
          'Rimuovi',
          () => {
            removeFromCollection(repo, id, 'word', it.id);
            announce('Rimosso dalla cartella (resta tra i salvati).');
            render('back');
          },
          { aria: `Rimuovi ${w.characters} ${w.pinyin} dalla cartella` },
        ),
      );
      li.append(actions);
      list.append(li);
    }
    box.append(list);
    if (!list.children.length)
      box.append(
        emptyState(
          'Cartella vuota',
          'Tieni premuta una card del Feed (o usa «Salva in una cartella») per fissarla qui.',
        ),
      );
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
