// Trascrizione elastica: UN solo componente per video, canzoni e articoli (FASE 4 rettificata).
//   Con orari  → righe «li.cue» con orario toccabile (riproduce da lì), riga attiva evidenziata (bordo + segno, non solo colore),
//                scorrimento automatico che si ferma quando l'utente scorre da sé.
//   Senza orari → testo statico selezionabile: nessuna riga attiva, nessuna riproduzione per riga.
// In entrambi i casi: parole toccabili (pinyin dal pulsante globale), navigazione da tastiera, pannello della parola (callback `onWord`)
// e selezione di una o più frasi → «Invia alle bozze» + toast. Il DOM sta qui; la logica pura in src/content/model.js.
import { formatTime } from '../media/subtitles.js';
import { nextPosition, NAV_KEYS } from '../reader/roving.js';
import { sentenceDraft, seekTargetOf } from '../content/model.js';

const HAS_ZH = /[㐀-鿿豈-﫿]/;
const TOAST_MS = 3200;
const STATE_LABEL = { past: 'già ascoltata', active: 'in corso', future: 'successiva' };

/** Testo di una selezione: si tolgono pinyin, orari e traduzioni (decorativi) e si compatta. */
export function selectionText(fragment) {
  const box = fragment.ownerDocument.createElement('div');
  box.append(fragment);
  box.querySelectorAll('.word-py, .cue-time, .cue-tr, [data-skip-copy]').forEach((n) => n.remove());
  return box.textContent.replace(/\s+/g, ' ').trim();
}

/**
 * @param host      elemento in cui disegnare: `ol` per il testo con orari, `div` per quello senza
 * @param segments  [{id,text,start|null,end,translation,paragraph}]
 * @param lexicon   {annotate} oppure null (testo senza parole toccabili)
 * @param onWord    (sel, el) quando si tocca una parola; sel = {text, syllables, pinyin, cue}
 * @param onSeek    (ms, segment) quando si tocca l'orario di una riga con tempo
 * @param content   {id,type,title,url,source}: da qui nasce la bozza di una frase selezionata
 */
export function mountTranscript({
  win,
  host,
  segments,
  lexicon = null,
  lang = 'zh-Hans',
  timed = segments.length > 0 && segments.every((s) => s.start != null),
  onWord = () => {},
  onSeek = () => {},
  content,
  say = () => {},
}) {
  const doc = win.document;
  const mk = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const cleanups = [];
  const on = (target, ev, fn, opts) => {
    target.addEventListener(ev, fn, opts);
    cleanups.push(() => target.removeEventListener(ev, fn, opts));
  };
  host.dataset.timed = String(timed);
  host.lang = lang;

  const rows = []; // elementi navigabili per riga (con orari: [orario, ...parole])
  const rowEls = []; // elemento di ogni segmento
  const wordMeta = new WeakMap();
  const parts = (seg) => {
    const out = [];
    const line = [];
    for (const piece of lexicon
      ? lexicon.annotate(seg.text)
      : [{ isWord: false, text: seg.text }]) {
      if (!piece.isWord) {
        out.push(doc.createTextNode(piece.text));
        continue;
      }
      const w = mk('span', 'word');
      w.setAttribute('role', 'button');
      w.tabIndex = -1;
      w.append(mk('span', 'word-py pinyin', piece.pinyin), mk('span', 'word-zh', piece.text));
      wordMeta.set(w, {
        text: piece.text,
        syllables: piece.syllables,
        pinyin: piece.pinyin,
        cue: seg,
      });
      out.push(w);
      line.push(w);
    }
    return { nodes: out, words: line };
  };

  const byParagraph = new Map();
  segments.forEach((seg, i) => {
    const { nodes, words } = parts(seg);
    if (timed) {
      const li = mk('li', 'cue');
      li.dataset.i = String(i);
      li.dataset.cue = seg.id;
      const t = mk('button', 'cue-time timestamp');
      t.type = 'button';
      t.innerHTML = `<span class="cue-mark" aria-hidden="true"></span><span>${formatTime(seg.start)}</span>`;
      t.setAttribute('aria-label', `Vai a ${formatTime(seg.start)}`);
      const body = mk('div', 'cue-body');
      const zh = mk('p', 'cue-zh hanzi');
      zh.lang = lang;
      zh.append(...nodes);
      body.append(zh);
      if (seg.translation) body.append(mk('p', 'cue-tr gloss', seg.translation));
      li.append(t, body);
      host.append(li);
      rows.push([t, ...words]);
      rowEls.push(li);
    } else {
      const key = seg.paragraph ?? 0;
      if (!byParagraph.has(key)) {
        const p = mk('p', 'article-p hanzi');
        byParagraph.set(key, p);
        host.append(p);
      }
      const s = mk('span', 'art-sent');
      s.dataset.cue = seg.id;
      s.append(...nodes);
      byParagraph.get(key).append(s);
      if (words.length) rows.push(words);
      rowEls.push(s);
    }
  });

  // ───────── Tastiera: un solo punto di tabulazione ─────────
  let pos = { row: 0, col: 0 };
  const applyRoving = () =>
    rows.forEach((r, ri) =>
      r.forEach((e, ci) => (e.tabIndex = ri === pos.row && ci === pos.col ? 0 : -1)),
    );
  applyRoving();
  on(host, 'focusin', (e) => {
    rows.forEach((r, ri) => {
      const ci = r.indexOf(e.target);
      if (ci >= 0) pos = { row: ri, col: ci };
    });
    applyRoving();
  });
  on(host, 'keydown', (e) => {
    const w = e.target.closest?.('.word');
    if (w && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      return onWord(wordMeta.get(w), w);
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

  on(host, 'click', (e) => {
    const w = e.target.closest('.word');
    // Un tocco che chiude una selezione non apre il pannello.
    if (w)
      return win.getSelection()?.isCollapsed !== false ? onWord(wordMeta.get(w), w) : undefined;
    const t = e.target.closest('.cue-time');
    if (!t) return;
    const i = Number(t.closest('.cue').dataset.i);
    const ms = seekTargetOf(segments[i]);
    if (ms != null) onSeek(ms, segments[i]);
  });

  // ───────── Selezione di una o più frasi → bozze ─────────
  const pop = mk('div', 'sel-pop');
  pop.hidden = true;
  const popBtn = mk('button', 'btn btn-primary', 'Invia alle bozze');
  popBtn.type = 'button';
  popBtn.dataset.sendDraft = '';
  pop.append(popBtn);
  doc.body.append(pop);
  const toastHost = mk('div', 'article-toasts');
  toastHost.setAttribute('role', 'status');
  doc.body.append(toastHost);
  let toastTimer = 0;
  const toast = (msg) => {
    const t = mk('div', 'toast');
    t.append(mk('span', null, msg));
    toastHost.replaceChildren(t);
    win.clearTimeout(toastTimer);
    toastTimer = win.setTimeout(() => t.remove(), TOAST_MS);
  };
  const selected = () => {
    const sel = win.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!host.contains(r.commonAncestorContainer)) return null;
    const text = selectionText(r.cloneContents());
    return HAS_ZH.test(text) ? { range: r, text } : null;
  };
  let raf = 0;
  const updatePop = () => {
    const s = selected();
    if (!s) {
      pop.hidden = true;
      return;
    }
    const rect = s.range.getBoundingClientRect();
    pop.hidden = false;
    const w = pop.offsetWidth || 160;
    pop.style.left = `${Math.round(Math.min(Math.max(rect.left, 8), win.innerWidth - w - 8))}px`;
    pop.style.top = `${Math.round(rect.top > 64 ? rect.top - 56 : rect.bottom + 8)}px`;
  };
  on(doc, 'selectionchange', () => {
    win.cancelAnimationFrame(raf);
    raf = win.requestAnimationFrame(updatePop);
  });
  on(popBtn, 'mousedown', (e) => e.preventDefault()); // la selezione resta mentre si tocca il pulsante
  on(popBtn, 'click', () => {
    const s = selected();
    if (!s) return;
    doc.dispatchEvent(
      new CustomEvent('ih:add-draft', {
        detail: {
          ...sentenceDraft(s.text, content),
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

  return {
    timed,
    rowEls,
    meta: (el) => wordMeta.get(el),
    /** Stati {past|active|future} per riga: solo con gli orari; senza, non c'è riga attiva. */
    setStates(states) {
      if (!timed) return;
      rowEls.forEach((li, i) => {
        if (li.dataset.state === states[i]) return;
        li.dataset.state = states[i];
        if (states[i] === 'active') li.setAttribute('aria-current', 'true');
        else li.removeAttribute('aria-current');
        li.querySelector('.cue-time').setAttribute(
          'aria-label',
          `Vai a ${formatTime(segments[i].start)}, frase ${STATE_LABEL[states[i]]}`,
        );
      });
    },
    scrollTo(i, behavior = 'auto') {
      rowEls[i]?.scrollIntoView({ block: 'center', behavior });
    },
    focusRow(id) {
      const el = rowEls.find((r) => r.dataset.cue === id);
      el?.scrollIntoView({ block: 'center' });
      el?.querySelector('.word')?.focus({ preventScroll: true });
    },
    destroy() {
      for (const fn of cleanups.splice(0)) fn();
      win.cancelAnimationFrame(raf);
      win.clearTimeout(toastTimer);
      pop.remove();
      toastHost.remove();
      host.replaceChildren();
    },
  };
}
