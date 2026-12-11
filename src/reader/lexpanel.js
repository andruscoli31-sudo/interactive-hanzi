// Pannello lessicale: parola, letture (tutte quelle del dizionario, la più probabile dal contesto per prima),
// significato, frase d'origine, esempi, fonte e azione "Aggiungi a Hanzi".
// Si apre senza fermare la riproduzione (nessun codice qui tocca l'adattatore).
import { formatTime } from '../media/subtitles.js';
import { readingsFor, partsOf, otherSentences } from '../lexicon/readings.js';
import { findSavedWord, saveWord, saveSentence, findSavedSentence } from '../library/repo.js';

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
const MAX_DEFS = 6;

/**
 * @param host elemento che ospita il pannello
 * @param ctx { repo, say(msg), seekTo(ms), content, cues, getDict() }  getDict → dizionario o null
 */
export function createLexPanel(host, ctx) {
  const doc = host.ownerDocument;

  function render(sel) {
    host.replaceChildren();
    const dict = ctx.getDict?.() ?? null;
    const readings = readingsFor(dict, sel.text, sel.syllables);
    let active = 0;

    const panel = el(doc, 'section', 'lex-panel lex-panel--flush');
    panel.setAttribute('aria-label', `Parola ${sel.text}`);
    panel.dataset.presentation = 'side';

    // ───────── Parola e lettura ─────────
    const zh = el(doc, 'span', 'hanzi', sel.text);
    zh.lang = 'zh-Hans';
    const py = el(doc, 'span', 'pinyin');
    py.dataset.testid = 'lex-pinyin';
    const word = el(doc, 'div', 'lex-word');
    word.append(zh, py);
    const close = el(doc, 'button', 'ctrl');
    close.type = 'button';
    close.dataset.lexClose = '';
    close.setAttribute('aria-label', 'Chiudi il pannello della parola');
    close.innerHTML =
      '<svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#close"/></svg>';
    const head = el(doc, 'div', 'lex-head');
    head.append(word, close);

    // ───────── Letture (solo se più di una) ─────────
    const readingBox = el(doc, 'div', 'lex-section');
    const pills = [];
    if (readings.length > 1) {
      readingBox.append(el(doc, 'span', 'lex-label', 'Letture'));
      const group = el(doc, 'div', 'reader-modes');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', `Letture di ${sel.text}`);
      group.dataset.testid = 'lex-readings';
      readings.forEach((r, i) => {
        const b = el(doc, 'button', 'pill', r.contextual ? `${r.pinyin} · nel contesto` : r.pinyin);
        b.type = 'button';
        b.dataset.reading = r.key;
        b.addEventListener('click', () => select(i));
        pills.push(b);
        group.append(b);
      });
      readingBox.append(group);
      const hint = el(doc, 'p', 'gloss', 'La parola ha più letture: scegli quella da salvare.');
      readingBox.append(hint);
    }

    // ───────── Significato ─────────
    const meanSec = el(doc, 'div', 'lex-section');
    meanSec.dataset.testid = 'lex-meaning';

    // ───────── Frase ─────────
    const ex = el(doc, 'div', 'lex-section');
    ex.append(el(doc, 'span', 'lex-label', 'Frase'));
    const exBox = el(doc, 'div', 'lex-example');
    const sZh = el(doc, 'p', 'hanzi', sel.cue.text);
    sZh.lang = 'zh-Hans';
    exBox.append(sZh);
    if (sel.cue.translation) exBox.append(el(doc, 'p', 'gloss', sel.cue.translation));
    ex.append(exBox);

    // ───────── Esempi ─────────
    const examples = el(doc, 'div', 'lex-section');
    examples.dataset.testid = 'lex-examples';
    const others = otherSentences(ctx.cues ?? [], sel.text, sel.cue.id);
    if (others.length) {
      examples.append(el(doc, 'span', 'lex-label', 'Altre frasi in questo contenuto'));
      const ul = el(doc, 'ul', 'lex-list');
      for (const c of others) {
        const li = el(doc, 'li');
        const b = el(doc, 'button', 'lex-jump');
        b.type = 'button';
        if (c.start != null) b.append(el(doc, 'span', 'timestamp', formatTime(c.start)));
        const t = el(doc, 'span', 'hanzi-inline', c.start != null ? ` ${c.text}` : c.text);
        t.lang = 'zh-Hans';
        b.append(t);
        b.addEventListener('click', () =>
          c.start != null ? ctx.seekTo(c.start) : ctx.goToCue?.(c),
        );
        li.append(b);
        ul.append(li);
      }
      examples.append(ul);
    }
    const compounds = dict ? dict.containing(sel.text, 5) : [];
    if (compounds.length) {
      examples.append(el(doc, 'span', 'lex-label', `Parole con ${sel.text}`));
      const ul = el(doc, 'ul', 'lex-list');
      for (const e of compounds) {
        const li = el(doc, 'li');
        const w = el(doc, 'span', 'hanzi-inline', e.word);
        w.lang = 'zh-Hans';
        li.append(w, el(doc, 'span', 'pinyin', ` ${e.pinyin}`));
        li.append(el(doc, 'span', 'gloss', ` – ${e.defs[0] ?? ''}`));
        ul.append(li);
      }
      examples.append(ul);
    }
    if (!others.length && !compounds.length) examples.hidden = true;

    // ───────── Fonte ─────────
    const src = el(doc, 'div', 'lex-section');
    src.append(el(doc, 'span', 'lex-label', 'Fonte'));
    const srcLine = el(
      doc,
      'p',
      'gloss',
      sel.cue.start != null ? `${ctx.content.title} · ` : ctx.content.title,
    );
    if (sel.cue.start != null)
      srcLine.append(el(doc, 'span', 'timestamp', formatTime(sel.cue.start)));
    src.append(srcLine);

    // ───────── Azioni ─────────
    const add = el(doc, 'button', 'btn btn-primary');
    add.type = 'button';
    add.dataset.addHanzi = '';
    const jump = el(doc, 'button', 'btn btn-secondary', 'Vai al punto');
    jump.type = 'button';
    jump.dataset.jump = '';
    jump.hidden = sel.cue.start == null; // negli articoli non c'è un punto della riproduzione
    jump.addEventListener('click', () => ctx.seekTo(sel.cue.start));
    const sentenceBtn = el(doc, 'button', 'btn btn-secondary');
    sentenceBtn.type = 'button';
    sentenceBtn.dataset.saveSentence = '';
    const draftBtn = el(doc, 'button', 'btn btn-secondary', 'Aggiungi alle bozze');
    draftBtn.type = 'button';
    draftBtn.dataset.addDraft = '';
    const actions = el(doc, 'div', 'lex-actions');
    actions.append(add, sentenceBtn, draftBtn, jump);
    const status = el(doc, 'p', 'gloss');
    status.setAttribute('role', 'status');
    status.dataset.testid = 'lex-status';

    const meaningOf = (r) => (r.defs.length ? r.defs.slice(0, 3).join('; ') : null);

    function drawMeaning(r) {
      meanSec.replaceChildren(el(doc, 'span', 'lex-label', 'Significato (inglese)'));
      if (r.defs.length) {
        const ul = el(doc, 'ul', 'lex-list');
        for (const d of r.defs.slice(0, MAX_DEFS)) ul.append(el(doc, 'li', 'gloss', d));
        meanSec.append(ul);
        if (r.defs.length > MAX_DEFS) {
          meanSec.append(
            el(doc, 'p', 'gloss', `… e altri ${r.defs.length - MAX_DEFS} significati.`),
          );
        }
      } else {
        const why = !dict
          ? 'Significato non disponibile: il dizionario non è stato caricato.'
          : 'Significato non disponibile: parola o lettura assente da CC-CEDICT.';
        meanSec.append(el(doc, 'p', 'gloss', why));
        const parts = partsOf(dict, sel.text, r.syllables).filter((p) => p.def);
        if (parts.length) {
          const ul = el(doc, 'ul', 'lex-list');
          for (const p of parts)
            ul.append(el(doc, 'li', 'gloss', `${p.ch} (${p.pinyin}): ${p.def}`));
          meanSec.append(el(doc, 'p', 'gloss', 'Parti della parola:'), ul);
        }
      }
    }

    const sentenceInput = () => ({
      sentence: sel.cue.text,
      translation: sel.cue.translation,
      timestamp_ms: sel.cue.start,
      segment_ref: sel.cue.id,
      content: ctx.content,
    });
    const refreshSentence = () => {
      const saved = Boolean(findSavedSentence(ctx.repo, sentenceInput()));
      sentenceBtn.textContent = saved ? 'Frase salvata' : 'Salva la frase';
      sentenceBtn.setAttribute('aria-pressed', String(saved));
    };
    const changed = () => doc.dispatchEvent(new CustomEvent('ih:library-changed'));
    sentenceBtn.addEventListener('click', () => {
      const res = saveSentence(ctx.repo, sentenceInput());
      refreshSentence();
      const msg =
        res.status === 'saved' ? 'Frase salvata.' : 'Frase già salvata: nessun duplicato creato.';
      status.textContent =
        msg + (res.persisted ? '' : ' Attenzione: non riesco a salvare sul dispositivo.');
      ctx.say?.(msg);
      changed();
    });
    draftBtn.addEventListener('click', () => {
      const r = readings[active];
      doc.dispatchEvent(
        new CustomEvent('ih:add-draft', {
          detail: {
            kind: 'word',
            characters: sel.text,
            syllables: r.syllables,
            meaning: meaningOf(r),
            content: ctx.content,
            announce: (msg) => {
              status.textContent = msg;
              ctx.say?.(msg);
            },
          },
        }),
      );
    });
    const refreshAdd = () => {
      const r = readings[active];
      const saved = findSavedWord(ctx.repo, sel.text, r.syllables);
      add.textContent = saved ? 'In Hanzi' : 'Aggiungi a Hanzi';
      add.setAttribute('aria-pressed', String(Boolean(saved)));
    };
    function select(i) {
      active = i;
      const r = readings[i];
      py.textContent = r.pinyin;
      pills.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      drawMeaning(r);
      status.textContent = '';
      refreshAdd();
      refreshSentence();
    }
    add.addEventListener('click', () => {
      const r = readings[active];
      const res = saveWord(ctx.repo, {
        characters: sel.text,
        syllables: r.syllables,
        meaning: meaningOf(r),
        sentence: sel.cue.text,
        translation: sel.cue.translation,
        timestamp_ms: sel.cue.start,
        segment_ref: sel.cue.id,
        content: ctx.content,
      });
      refreshAdd();
      changed();
      status.textContent =
        MESSAGES[res.status] +
        (res.persisted
          ? ''
          : ' Attenzione: non riesco a salvare sul dispositivo, la parola resta solo fino alla chiusura.');
      ctx.say?.(MESSAGES[res.status]);
    });

    select(0);
    panel.append(head, readingBox, meanSec, ex, examples, src, actions, status);
    host.append(panel);
    return { close, panel };
  }

  return { render, clear: () => host.replaceChildren() };
}
