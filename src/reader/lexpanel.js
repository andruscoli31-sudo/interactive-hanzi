// Pannello lessicale: parola, pinyin, significato, frase d'origine, fonte e azione "Aggiungi a Hanzi".
// Si apre senza fermare la riproduzione (nessun codice qui tocca l'adattatore).
import { formatTime } from '../media/subtitles.js';
import { lookup } from '../lexicon/demo-glossary.js';
import { findSavedWord, saveWord } from '../library/repo.js';

const el = (doc, tag, cls, text) => {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const MESSAGES = {
  saved: 'Parola aggiunta a Hanzi.',
  'new-context': 'Questa parola era già in Hanzi: ho aggiunto il nuovo contesto.',
  duplicate: 'Già in Hanzi con questo contesto: nessun duplicato creato.',
};

/**
 * @param host elemento che ospita il pannello
 * @param ctx { repo, say(msg), seekTo(ms), content }
 */
export function createLexPanel(host, ctx) {
  const doc = host.ownerDocument;

  function render(sel) {
    // sel: { text, syllables, pinyin, cue }
    host.replaceChildren();
    const meaning = lookup(sel.text);
    const panel = el(doc, 'section', 'lex-panel lex-panel--flush');
    panel.setAttribute('aria-label', `Parola ${sel.text}`);
    panel.dataset.presentation = 'side';

    const word = el(doc, 'div', 'lex-word');
    const zh = el(doc, 'span', 'hanzi', sel.text);
    zh.lang = 'zh-Hans';
    const py = el(doc, 'span', 'pinyin', sel.pinyin);
    py.dataset.testid = 'lex-pinyin';
    word.append(zh, py);

    const close = el(doc, 'button', 'ctrl');
    close.type = 'button';
    close.dataset.lexClose = '';
    close.setAttribute('aria-label', 'Chiudi il pannello della parola');
    close.innerHTML =
      '<svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#close"/></svg>';
    const head = el(doc, 'div', 'lex-head');
    head.append(word, close);

    const meanSec = el(doc, 'div', 'lex-section');
    meanSec.append(el(doc, 'span', 'lex-label', 'Significato'));
    meanSec.append(
      el(
        doc,
        'p',
        'gloss',
        meaning ?? 'Significato non disponibile (il dizionario arriva nella PARTE 5).',
      ),
    );

    const ex = el(doc, 'div', 'lex-section');
    ex.append(el(doc, 'span', 'lex-label', 'Frase'));
    const exBox = el(doc, 'div', 'lex-example');
    const sZh = el(doc, 'p', 'hanzi', sel.cue.text);
    sZh.lang = 'zh-Hans';
    exBox.append(sZh);
    if (sel.cue.translation) exBox.append(el(doc, 'p', 'gloss', sel.cue.translation));
    ex.append(exBox);

    const src = el(doc, 'div', 'lex-section');
    src.append(el(doc, 'span', 'lex-label', 'Fonte'));
    const srcLine = el(doc, 'p', 'gloss', `${ctx.content.title} · `);
    const ts = el(doc, 'span', 'timestamp', formatTime(sel.cue.start));
    srcLine.append(ts);
    src.append(srcLine);
    const jump = el(doc, 'button', 'btn btn-secondary', 'Vai al punto');
    jump.type = 'button';
    jump.dataset.jump = '';
    jump.addEventListener('click', () => ctx.seekTo(sel.cue.start));

    const actions = el(doc, 'div', 'lex-actions');
    const add = el(doc, 'button', 'btn btn-primary');
    add.type = 'button';
    add.dataset.addHanzi = '';
    const status = el(doc, 'p', 'gloss');
    status.setAttribute('role', 'status');
    status.dataset.testid = 'lex-status';
    const refresh = () => {
      const saved = findSavedWord(ctx.repo, sel.text, sel.syllables);
      add.textContent = saved ? 'In Hanzi' : 'Aggiungi a Hanzi';
      add.setAttribute('aria-pressed', String(Boolean(saved)));
    };
    refresh();
    add.addEventListener('click', () => {
      const r = saveWord(ctx.repo, {
        characters: sel.text,
        syllables: sel.syllables,
        meaning,
        sentence: sel.cue.text,
        translation: sel.cue.translation,
        timestamp_ms: sel.cue.start,
        segment_ref: sel.cue.id,
        content: ctx.content,
      });
      refresh();
      status.textContent =
        MESSAGES[r.status] +
        (r.persisted
          ? ''
          : ' Attenzione: non riesco a salvare sul dispositivo, la parola resta solo fino alla chiusura.');
      ctx.say?.(MESSAGES[r.status]);
    });
    actions.append(add, jump);

    panel.append(head, meanSec, ex, src, actions, status);
    host.append(panel);
    return { close, panel };
  }

  function clear() {
    host.replaceChildren();
  }
  return { render, clear };
}
