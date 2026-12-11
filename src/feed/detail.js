// Schermata di dettaglio di una card del Feed, dentro l'app (FASE 2). Video non apribili nel lettore e articoli RSS:
// titolo, pinyin, estratto e «Apri sul sito» (il testo completo di molte fonti non è incorporabile: non lo si salva né lo si mostra).
// I video YouTube e i contenuti salvati apribili vanno nel lettore (routeFor in view.js), non qui. Test: tests/e2e/feed.e2e.cjs.
import { TYPE_LABELS } from './store.js';
import { mountArticle } from './article-view.js';
import { buildModel, lyricsToParagraphs } from '../content/model.js';
import { loadLyrics, saveLyrics } from '../content/lyrics.js';

const TEXT_TYPES = ['news', 'blog', 'text', 'other'];
/** Articoli e pagine da leggere nell'app (testo selezionabile); video e musica restano con il rimando al sito. */
export const isReadable = (card) => TEXT_TYPES.includes(card.type) && Boolean(card.url);

const DATE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

/** Perché si rimanda al sito: dipende dalla tipologia (video/musica non incorporabili, articoli con testo non incorporabile). */
export function embedNote(card) {
  if (card.kind === 'saved' && !card.url)
    return 'Questo contenuto salvato non ha un indirizzo da aprire.';
  if (card.type === 'video' || card.type === 'music')
    return 'Questo contenuto non si può incorporare nell’app: guardalo o ascoltalo sul sito.';
  return 'Il testo completo di questa fonte non si può incorporare nell’app: leggilo sul sito.';
}

export function renderDetail({
  doc,
  host,
  card,
  titlePinyin = null,
  onDraft = () => {},
  article = null,
}) {
  const h = (tag, cls, text, attrs = {}) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  host.replaceChildren();
  const root = h('div', 'feed-detail', null, { 'data-testid': 'detail' });

  const head = h('div', 'reader-head');
  const back = h('a', 'btn btn-secondary', null, { href: '#feed', 'data-go': 'home' });
  back.innerHTML =
    '<svg class="icon icon--sm" aria-hidden="true"><use href="src/design/icons.svg#back"/></svg><span>Feed</span>';
  back.setAttribute('aria-label', 'Torna al Feed');
  head.append(back);
  root.append(head);

  if (!card) {
    const box = h('div', 'empty-state');
    box.append(
      h('h3', null, 'Contenuto non trovato', { tabindex: '-1', 'data-focus': '' }),
      h(
        'p',
        null,
        'Questo elemento non è più nel Feed (la fonte è stata rimossa o disattivata). Torna all’elenco.',
      ),
    );
    root.append(box);
    host.append(root);
    return { title: 'Contenuto non trovato', destroy() {} };
  }

  const placeholder = h('div', `feed-detail-band thumb--${card.type}`, null, {
    'aria-hidden': 'true',
  });
  placeholder.innerHTML = `<svg class="icon icon--stage"><use href="src/design/icons.svg#${
    { video: 'video', music: 'music', news: 'news', blog: 'book', text: 'book' }[card.type] ??
    'link'
  }"/></svg>`;
  root.append(placeholder);

  const meta = h('p', 'feed-meta');
  meta.append(h('span', 'tag', TYPE_LABELS[card.type] ?? 'Altro'));
  const bits = [card.source, card.date ? DATE.format(new Date(card.date)) : null].filter(Boolean);
  meta.append(h('span', 'timestamp', ` ${bits.join(' · ')}`));
  if (card.language === 'zh-Hant') meta.append(h('span', 'timestamp', ' · caratteri tradizionali'));
  if (card.saved)
    meta.append(h('span', 'feed-saved', `Salvato (${card.savedCount})`, { 'data-saved': '' }));
  root.append(meta);

  const lang = /^zh/.test(card.language ?? '') ? card.language : null;
  const title = h('h3', 'title feed-detail-title', card.title, {
    tabindex: '-1',
    'data-focus': '',
  });
  if (lang) title.lang = lang;
  root.append(title);
  const titleLine = h('p', 'pinyin feed-detail-pinyin', '', { 'data-py': '' });
  root.append(titleLine);

  const song = card.type === 'music';
  const lyricsKey = card.readerKey ?? card.url ?? card.id;
  const model = buildModel({
    card,
    lyrics: article?.storage ? loadLyrics(article.storage, lyricsKey) : null,
  });
  const readable = Boolean(article) && (isReadable(card) || song);
  let excerptLine = null;
  if (card.excerpt && !readable) {
    const ex = h('p', 'feed-excerpt', card.excerpt, { 'data-excerpt': '' });
    if (lang) ex.lang = lang;
    root.append(ex);
    excerptLine = h('p', 'pinyin', '', { 'data-py': '' });
    root.append(excerptLine);
  }

  // Parte Media: un file audio solo se la fonte lo offre e lo consente (il lettore del browser, senza sincronizzare le righe).
  if (model.media?.kind === 'audio') {
    const audio = h('audio', 'detail-audio', null, {
      controls: '',
      preload: 'none',
      src: model.media.url,
      'data-testid': 'detail-audio',
      'aria-label': `Ascolta: ${card.title}`,
    });
    root.append(audio);
  }

  let articleHost = null;
  if (readable) {
    articleHost = h('div', 'article-host');
    root.append(articleHost);
  }
  root.append(
    h('p', 'gloss feed-note', embedNote(card), {
      'data-embed-note': '',
      ...(readable ? { hidden: '' } : {}),
    }),
  );

  const live = h('p', 'visually-hidden', '', { role: 'status' });
  const lyricsBox =
    song && readable ? h('div', 'lyrics-box', null, { 'data-testid': 'lyrics' }) : null;
  const actions = h('div', 'feed-actions-row');
  if (card.url) {
    const open = h('a', 'btn btn-primary', model.actions.site.label, {
      href: card.url,
      target: '_blank',
      rel: 'noopener noreferrer',
      'data-open-site': '',
    });
    open.append(h('span', 'visually-hidden', ' (si apre in una nuova scheda)'));
    actions.append(open);
  }
  const draft = h('button', 'btn btn-secondary', 'Aggiungi alle bozze', { type: 'button' });
  draft.setAttribute('aria-label', `Aggiungi alle bozze: ${card.title}`);
  draft.addEventListener('click', () =>
    onDraft({
      text: `${card.title}\n${card.url ?? ''}`.trim(),
      announce: (m) => (live.textContent = m),
    }),
  );
  actions.append(draft);
  root.append(actions, live);
  host.append(root);

  // Il pinyin si riempie appena la libreria è pronta; senza cinese la riga non c'è.
  const fill = async (el, text) => {
    const py = titlePinyin ? await titlePinyin.of(text) : '';
    if (py) el.textContent = py;
    else el.remove();
  };
  fill(titleLine, card.title);
  if (excerptLine) fill(excerptLine, card.excerpt);

  let mounted = null;
  const content = {
    id: card.readerKey ?? `web:${card.url}`,
    type: card.type,
    title: card.title,
    url: card.url,
    source: card.source,
  };
  const mountText = (paragraphs = null) => {
    mounted?.destroy();
    mounted = mountArticle({ ...article, host: articleHost, card, content, paragraphs });
  };
  if (articleHost && !song) mountText();
  if (articleHost && song) {
    // Canzone: testo incollato dall'utente (resta sul dispositivo, non entra nello schema condiviso).
    articleHost.after(lyricsBox);
    const showForm = (initial = '') => {
      mounted?.destroy();
      mounted = null;
      articleHost.replaceChildren();
      lyricsBox.replaceChildren();
      const label = h('label', 'timestamp', 'Incolla il testo', { for: 'lyrics-input' });
      const area = h('textarea', 'lyrics-input', initial, {
        id: 'lyrics-input',
        rows: '8',
        lang: 'zh-Hans',
        'data-testid': 'lyrics-input',
      });
      const save = h('button', 'btn btn-primary', 'Salva il testo', {
        type: 'button',
        'data-save-lyrics': '',
      });
      const hint = h(
        'p',
        'gloss feed-note',
        'Incolla il testo della canzone, una riga per verso. Resta solo su questo dispositivo.',
      );
      save.addEventListener('click', () => {
        if (!lyricsToParagraphs(area.value).length) {
          live.textContent = 'Incolla prima il testo della canzone.';
          return;
        }
        saveLyrics(article.storage, lyricsKey, area.value);
        showText(area.value);
      });
      lyricsBox.append(label, area, save, hint);
    };
    const showText = (text) => {
      lyricsBox.replaceChildren();
      const edit = h('button', 'btn btn-secondary', 'Modifica il testo', {
        type: 'button',
        'data-edit-lyrics': '',
      });
      edit.addEventListener('click', () => showForm(text));
      lyricsBox.append(edit);
      mountText(lyricsToParagraphs(text));
    };
    const saved = loadLyrics(article.storage, lyricsKey);
    if (saved) showText(saved);
    else showForm();
  }
  return { title: card.title, destroy: () => mounted?.destroy() };
}
