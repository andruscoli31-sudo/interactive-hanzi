// Ricerca su YouTube nel Feed (PARTE 12). Risultati: titolo, canale, data, durata, estratto (nessuna immagine di terzi).
// «Apri nel lettore» usa il lettore incorporato; i sottotitoli (SRT/VTT) li porta l'utente. Test e2e: tests/e2e/youtube.e2e.cjs.
import { formatDuration } from './api.js';

const DATE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

export function initYouTube({ doc, host, api, onOpen, onAddToFeed, isInFeed = () => false }) {
  // Scheda «YouTube» di Ricerca: lo stato (chiave o funzione non pubblicata) è sempre scritto in chiaro.
  const h = (tag, cls, text, attrs = {}) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const box = h('div', 'yt-search', null, { 'data-yt': '' });
  const form = h('form', 'feed-form yt-form', null, { novalidate: '' });
  const q = h('input', null, null, {
    id: 'yt-q',
    type: 'search',
    name: 'q',
    autocomplete: 'off',
    placeholder: 'Es. 中文 新闻 慢速',
    maxlength: '100',
  });
  const f1 = h('div', 'feed-field');
  f1.append(h('label', null, 'Cosa vuoi guardare?', { for: 'yt-q' }), q);
  const dur = h('select', null, null, { id: 'yt-dur', name: 'duration' });
  for (const [v, l] of [
    ['', 'Qualsiasi durata'],
    ['short', 'Brevi (meno di 4 minuti)'],
    ['medium', 'Medi (4–20 minuti)'],
    ['long', 'Lunghi (più di 20 minuti)'],
  ])
    dur.append(h('option', null, l, { value: v }));
  const f2 = h('div', 'feed-field');
  f2.append(h('label', null, 'Durata', { for: 'yt-dur' }), dur);
  const go = h('button', 'btn btn-primary', 'Cerca', { type: 'submit' });
  form.append(f1, f2, go);
  const note = h('p', 'gloss feed-note', '', { 'data-yt-note': '', role: 'status' });
  const live = h('p', 'gloss', '', { role: 'status', 'data-yt-status': '' });
  const error = h('p', 'feed-error', '', { role: 'alert', 'data-yt-error': '' });
  const list = h('ul', 'feed-list', null, {
    'aria-label': 'Risultati su YouTube',
    'data-yt-list': '',
  });
  box.append(
    h(
      'p',
      'gloss',
      'Cerca video incorporabili in cinese. Per leggere con parole cliccabili aggiungi tu i sottotitoli (file SRT o VTT): YouTube non li mette a disposizione dell’app.',
    ),
    note,
    form,
    live,
    error,
    list,
  );
  host.replaceChildren(box);

  const refreshNote = () => {
    note.textContent = api.available ? '' : api.reason();
    note.hidden = api.available;
    go.disabled = !api.available;
    q.disabled = !api.available;
    dur.disabled = !api.available;
  };
  refreshNote();

  function render(results) {
    list.replaceChildren();
    for (const r of results) {
      const li = h('li');
      const card = h('article', 'feed-card');
      const meta = h('p', 'feed-meta');
      meta.append(h('span', 'tag tag--audio', 'Video'));
      const bits = [
        r.channel,
        r.published_at ? DATE.format(new Date(r.published_at)) : null,
        formatDuration(r.duration_sec),
      ].filter(Boolean);
      meta.append(h('span', 'timestamp', ` ${bits.join(' · ')}`));
      const title = h('h3', 'feed-title', r.title, { lang: 'zh-Hans' });
      card.append(meta, title);
      if (r.excerpt) card.append(h('p', 'feed-excerpt', r.excerpt, { lang: 'zh-Hans' }));
      const row = h('div', 'feed-actions-row');
      const open = h('button', 'btn btn-primary', 'Apri nel lettore', { type: 'button' });
      open.setAttribute('aria-label', `Apri nel lettore: ${r.title}`);
      open.dataset.ytOpen = r.id;
      open.addEventListener('click', () => onOpen(r));
      const add = h(
        'button',
        'btn btn-secondary',
        isInFeed(r) ? 'Già nel Feed' : 'Aggiungi al Feed',
        { type: 'button' },
      );
      add.setAttribute('aria-label', `${add.textContent}: ${r.title}`);
      add.disabled = isInFeed(r);
      add.addEventListener('click', () => {
        onAddToFeed(r);
        add.textContent = 'Già nel Feed';
        add.setAttribute('aria-label', `Già nel Feed: ${r.title}`);
        add.disabled = true;
        live.textContent = `Aggiunto al Feed: ${r.title}.`;
      });
      const ext = h('a', 'btn btn-secondary', 'Apri su YouTube', {
        href: `https://www.youtube.com/watch?v=${r.id}`,
        target: '_blank',
        rel: 'noopener noreferrer',
      });
      ext.append(h('span', 'visually-hidden', ' (si apre in una nuova scheda)'));
      row.append(open, add, ext);
      card.append(row);
      li.append(card);
      list.append(li);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    live.textContent = '';
    list.replaceChildren();
    if (!q.value.trim()) {
      error.textContent = 'Scrivi cosa cercare.';
      q.focus();
      return;
    }
    go.disabled = true;
    go.textContent = 'Cerco…';
    try {
      const results = await api.search(q.value, { duration: dur.value || undefined });
      render(results);
      live.textContent = results.length
        ? `${results.length} ${results.length === 1 ? 'video trovato' : 'video trovati'}.`
        : 'Nessun video trovato: prova con altre parole.';
    } catch (err) {
      error.textContent = err.message;
    } finally {
      go.textContent = 'Cerca';
      refreshNote();
    }
  });

  return { refreshNote };
}
