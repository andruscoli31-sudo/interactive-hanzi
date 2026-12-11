// Testo di un articolo dentro l'app (rettifica FASE 2): frasi con parole toccabili, pinyin secondo il pulsante globale,
// pannello della parola (stesso del lettore), selezione di una frase → «Invia alle bozze» con toast.
// Il testo arriva dalla funzione `feed` (mode=article) solo se il sito lo consente; altrimenti si legge l'estratto, con lo stesso
// comportamento, e un messaggio chiaro con «Apri sul sito». Logica senza DOM in article.js (tests/feed-article.test.js).
import { articleCues, cleanSelectionText, loadArticle } from './article.js';
import { loadLexicon } from '../lexicon/service.js';
import { createLexPanel } from '../reader/lexpanel.js';
import { nextPosition, NAV_KEYS } from '../reader/roving.js';

const HAS_ZH = /[㐀-鿿豈-﫿]/;
const TOAST_MS = 3200;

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
  const on = (target, ev, fn, opts) => {
    target.addEventListener(ev, fn, opts);
    cleanups.push(() => target.removeEventListener(ev, fn, opts));
  };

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
    goToCue: (c) => {
      const el = wrap.querySelector(`[data-cue="${c.id}"]`);
      el?.scrollIntoView({ block: 'center' });
      el?.querySelector('.word')?.focus({ preventScroll: true });
    },
  });
  function closeLex(restoreFocus) {
    app.dataset.lex = 'closed';
    lex.clear();
    const w = selectedWord;
    w?.removeAttribute('aria-pressed');
    selectedWord = null;
    if (restoreFocus && w?.isConnected) w.focus({ preventScroll: true });
  }
  const wordMeta = new WeakMap();
  function selectWord(el) {
    const sel = wordMeta.get(el);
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

  // ───────── Testo ─────────
  const rows = [];
  let pos = { row: 0, col: 0 };
  const applyRoving = () =>
    rows.forEach((r, ri) =>
      r.forEach((e, ci) => (e.tabIndex = ri === pos.row && ci === pos.col ? 0 : -1)),
    );

  function drawText(paragraphs) {
    const body = mk('div', 'article-text');
    body.lang = lang;
    cues = articleCues(paragraphs);
    const byParagraph = new Map();
    for (const cue of cues) {
      if (!byParagraph.has(cue.paragraph)) {
        const p = mk('p', 'article-p hanzi');
        byParagraph.set(cue.paragraph, p);
        body.append(p);
      }
      const s = mk('span', 'art-sent');
      s.dataset.cue = cue.id;
      const els = [];
      for (const seg of lexicon
        ? lexicon.annotate(cue.text)
        : [{ isWord: false, text: cue.text }]) {
        if (!seg.isWord) {
          s.append(doc.createTextNode(seg.text));
          continue;
        }
        const w = mk('span', 'word');
        w.setAttribute('role', 'button');
        w.tabIndex = -1;
        w.append(mk('span', 'word-py pinyin', seg.pinyin), mk('span', 'word-zh', seg.text));
        wordMeta.set(w, { text: seg.text, syllables: seg.syllables, pinyin: seg.pinyin, cue });
        s.append(w);
        els.push(w);
      }
      if (els.length) rows.push(els);
      byParagraph.get(cue.paragraph).append(s);
    }
    applyRoving();
    on(body, 'click', (e) => {
      const w = e.target.closest('.word');
      // Un tocco che chiude una selezione non apre il pannello.
      if (w && win.getSelection()?.isCollapsed !== false) selectWord(w);
    });
    on(body, 'keydown', (e) => {
      const w = e.target.closest?.('.word');
      if (w && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        return selectWord(w);
      }
      if (!NAV_KEYS.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      pos = nextPosition(
        rows.map((r) => r.length),
        pos,
        e.key,
      );
      applyRoving();
      rows[pos.row][pos.col].focus();
    });
    on(body, 'focusin', (e) => {
      rows.forEach((r, ri) => {
        const ci = r.indexOf(e.target);
        if (ci >= 0) pos = { row: ri, col: ci };
      });
      applyRoving();
    });
    return body;
  }

  // ───────── Selezione di una frase → bozze ─────────
  const pop = mk('div', 'sel-pop');
  pop.hidden = true;
  const popBtn = mk('button', 'btn btn-primary', 'Invia alle bozze');
  popBtn.type = 'button';
  popBtn.dataset.sendDraft = '';
  pop.append(popBtn);
  host.append(pop);
  const toastHost = mk('div', 'article-toasts');
  toastHost.setAttribute('role', 'status');
  doc.body.append(toastHost);
  cleanups.push(() => toastHost.remove());
  let toastTimer = 0;
  function toast(msg) {
    const t = mk('div', 'toast');
    t.append(mk('span', null, msg));
    toastHost.replaceChildren(t);
    win.clearTimeout(toastTimer);
    toastTimer = win.setTimeout(() => t.remove(), TOAST_MS);
  }
  cleanups.push(() => win.clearTimeout(toastTimer));

  const selectedRange = () => {
    const sel = win.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    const text = wrap.querySelector('.article-text');
    if (!text || !text.contains(r.commonAncestorContainer)) return null;
    const t = cleanSelectionText(r.cloneContents());
    return HAS_ZH.test(t) ? { range: r, text: t } : null;
  };
  let raf = 0;
  const updatePop = () => {
    const s = selectedRange();
    if (!s) {
      pop.hidden = true;
      return;
    }
    const rect = s.range.getBoundingClientRect();
    pop.hidden = false;
    const w = pop.offsetWidth || 160;
    const left = Math.min(Math.max(rect.left, 8), win.innerWidth - w - 8);
    const top = rect.top > 64 ? rect.top - 56 : rect.bottom + 8;
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  };
  on(doc, 'selectionchange', () => {
    win.cancelAnimationFrame(raf);
    raf = win.requestAnimationFrame(updatePop);
  });
  cleanups.push(() => win.cancelAnimationFrame(raf));
  on(popBtn, 'mousedown', (e) => e.preventDefault()); // la selezione resta mentre si tocca il pulsante
  on(popBtn, 'click', () => {
    const s = selectedRange();
    if (!s) return;
    doc.dispatchEvent(
      new CustomEvent('ih:add-draft', {
        detail: {
          kind: 'sentence',
          text: s.text,
          content,
          announce: (m) => {
            toast(m);
            say(m);
          },
        },
      }),
    );
    win.getSelection()?.removeAllRanges();
    pop.hidden = true;
  });

  // ───────── Stati ─────────
  async function load() {
    wrap.replaceChildren(mk('p', 'gloss', 'Carico il testo…'));
    wrap.setAttribute('aria-busy', 'true');
    setNote('');
    const [lx, res] = await Promise.all([
      loadLex().catch(() => null),
      loadArticle({ api, url: card.url, storage }),
    ]);
    if (!alive) return;
    lexicon = lx;
    wrap.removeAttribute('aria-busy');
    wrap.replaceChildren();
    rows.length = 0;
    pos = { row: 0, col: 0 };
    if (res.status === 'ok') {
      wrap.append(drawText(res.paragraphs));
      setNote(
        res.truncated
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
      for (const fn of cleanups.splice(0)) fn();
      pop.remove();
    },
  };
}
