// Testo di un articolo dentro l'app (rettifica FASE 2): frasi con parole toccabili, pinyin secondo il pulsante globale,
// pannello della parola (stesso del lettore), selezione di una frase → «Invia alle bozze» con toast.
// Il testo arriva dalla funzione `feed` (mode=article) solo se il sito lo consente; altrimenti si legge l'estratto, con lo stesso
// comportamento, e un messaggio chiaro con «Apri sul sito». Logica senza DOM in article.js (tests/feed-article.test.js).
import { articleCues, loadArticle } from './article.js';
import { mountTranscript } from '../transcript/transcript.js';
import { loadLexicon } from '../lexicon/service.js';
import { createLexPanel } from '../reader/lexpanel.js';

export function mountArticle({
  win,
  host,
  card,
  content,
  api,
  storage,
  repo,
  app,
  lexHost,
  say = () => {},
  loadLex = loadLexicon,
  paragraphs: given = null,
}) {
  const doc = win.document;
  const mk = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  let alive = true;
  let selectedWord = null;
  let cues = [];
  let lexicon = null;
  const cleanups = [];

  const wrap = mk('section', 'article');
  wrap.dataset.testid = 'article';
  wrap.setAttribute('aria-label', 'Testo');
  host.append(wrap);

  const lang = /^zh/.test(card.language ?? '') ? card.language : 'zh-Hans';
  const noteEl = host.parentElement?.querySelector('[data-embed-note]') ?? mk('p');
  const setNote = (text) => {
    noteEl.textContent = text;
    noteEl.hidden = !text;
  };

  // ───────── Pannello della parola ─────────
  const lex = createLexPanel(lexHost, {
    repo,
    content,
    seekTo: () => {},
    say,
    cues: [],
    getDict: () => lexicon?.dict ?? null,
    goToCue: (c) => transcript?.focusRow(c.id),
  });
  function closeLex(restoreFocus) {
    app.dataset.lex = 'closed';
    lex.clear();
    const w = selectedWord;
    w?.removeAttribute('aria-pressed');
    selectedWord = null;
    if (restoreFocus && w?.isConnected) w.focus({ preventScroll: true });
  }
  function selectWord(sel, el) {
    if (!sel) return;
    selectedWord?.removeAttribute('aria-pressed');
    selectedWord = el;
    el.setAttribute('aria-pressed', 'true');
    const { close, panel } = lex.render(sel);
    close.addEventListener('click', () => closeLex(true));
    app.dataset.lex = 'open';
    say(`${sel.text}, ${sel.pinyin}: pannello della parola aperto`);
    if (!win.matchMedia('(min-width: 1100px)').matches) {
      panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
    }
  }

  // ───────── Testo: componente unico della trascrizione (senza orari) ─────────
  let transcript = null;
  function drawText(paragraphs) {
    transcript?.destroy();
    const body = mk('div', 'article-text transcript');
    cues = articleCues(paragraphs);
    transcript = mountTranscript({
      win,
      host: body,
      segments: cues,
      lexicon,
      lang,
      timed: false,
      content,
      say,
      onWord: (sel, el) => selectWord(sel, el),
    });
    return body;
  }

  // ───────── Stati ─────────
  async function load() {
    wrap.replaceChildren(mk('p', 'gloss', 'Carico il testo…'));
    wrap.setAttribute('aria-busy', 'true');
    setNote('');
    const [lx, res] = await Promise.all([
      loadLex().catch(() => null),
      given
        ? { status: 'ok', paragraphs: given, truncated: false, local: true }
        : loadArticle({ api, url: card.url, storage }),
    ]);
    if (!alive) return;
    lexicon = lx;
    wrap.removeAttribute('aria-busy');
    transcript?.destroy();
    transcript = null;
    wrap.replaceChildren();
    if (res.status === 'ok') {
      wrap.append(drawText(res.paragraphs));
      setNote(
        res.local
          ? 'Testo incollato da te: resta su questo dispositivo.'
          : res.truncated
            ? 'Testo accorciato: il resto è sul sito.'
            : 'Testo letto dalla pagina originale: il sito resta la fonte.',
      );
      return;
    }
    if (card.excerpt) wrap.append(drawText([card.excerpt]));
    const box = mk('div', 'article-fallback');
    box.dataset.testid = 'article-fallback';
    box.append(mk('p', 'gloss feed-note', res.message));
    const actions = mk('div', 'feed-actions-row');
    if (res.retry) {
      const retry = mk('button', 'btn btn-secondary', 'Riprova');
      retry.type = 'button';
      retry.dataset.retry = '';
      retry.addEventListener('click', () => load());
      actions.append(retry);
    }
    const back = mk('a', 'btn btn-secondary', 'Torna al Feed');
    back.href = '#feed';
    back.dataset.go = 'home';
    actions.append(back);
    box.append(actions);
    wrap.append(box);
    setNote(''); // il messaggio è già nel riquadro del testo
  }
  load();

  return {
    destroy() {
      alive = false;
      closeLex(false);
      lex.clear();
      transcript?.destroy();
      for (const fn of cleanups.splice(0)) fn();
    },
  };
}
