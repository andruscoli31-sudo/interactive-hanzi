// Vista Impostazioni: Aspetto, Lettura, Contenuti, Fonti, Dati. Ogni controllo scrive in `settings`
// (che salva nel dispositivo) e l'app applica subito l'effetto (src/app.js). Test e2e: tests/e2e/settings.e2e.cjs.
import {
  THEMES,
  ACCENTS,
  TEXT_SIZES,
  TRANSCRIPT_SIZES,
  RATES,
  CONTENT_TYPES,
  INTERESTS,
  LABELS,
} from './settings.js';
import { TYPE_LABELS, removeSource, setSourceEnabled } from '../feed/store.js';
import { createBackup, backupFileName, parseBackup, applyBackup } from './backup.js';
import { saveTextFile } from '../platform.js';

export function initSettingsView({
  doc,
  win,
  host,
  settings,
  feedStore,
  storage,
  remote,
  initialStatus = '',
  onFeedChange,
  onRestored,
}) {
  const h = (tag, cls, text, attrs = {}) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  let status = initialStatus;
  let importMode = 'replace';
  let confirmRemove = null;

  const choice = (legend, options, labelOf, value, onPick, name) => {
    const fs = h('fieldset', 'set-group');
    fs.append(h('legend', null, legend));
    const row = h('div', 'set-pills');
    for (const o of options) {
      const b = h('button', 'pill', labelOf(o), { type: 'button' });
      b.dataset.setting = name;
      b.dataset.value = String(o);
      b.setAttribute('aria-pressed', String(o === value));
      b.addEventListener('click', () => onPick(o));
      row.append(b);
    }
    fs.append(row);
    return fs;
  };
  const multi = (legend, options, labelOf, selected, onToggle, name, hint) => {
    const fs = h('fieldset', 'set-group');
    fs.append(h('legend', null, legend));
    if (hint) fs.append(h('p', 'gloss', hint));
    const row = h('div', 'set-pills');
    for (const o of options) {
      const b = h('button', 'pill', labelOf(o), { type: 'button' });
      b.dataset.setting = name;
      b.dataset.value = o;
      b.setAttribute('aria-pressed', String(selected.includes(o)));
      b.addEventListener('click', () => onToggle(o));
      row.append(b);
    }
    fs.append(row);
    return fs;
  };
  const toggle = (label, on, onChange, name, hint) => {
    const w = h('div', 'set-group');
    const b = h('button', 'pill', `${label}: ${on ? 'attivo' : 'disattivato'}`, { type: 'button' });
    b.dataset.setting = name;
    b.setAttribute('aria-pressed', String(on));
    b.addEventListener('click', () => onChange(!on));
    w.append(b);
    if (hint) w.append(h('p', 'gloss', hint));
    return w;
  };
  const section = (id, title, ...children) => {
    const s = h('section', 'set-section', null, { 'aria-labelledby': `set-${id}` });
    s.append(h('h3', 'title', title, { id: `set-${id}` }), ...children);
    return s;
  };

  const set = (patch, key) => {
    settings.update(patch);
    render(key);
  };

  function render(focusSelector) {
    const s = settings.get();
    const root = h('div', 'set');
    const back = h('a', 'btn btn-secondary', '‹ Torna al Feed', { href: '#feed' });
    back.dataset.go = 'home';
    root.append(back);

    root.append(
      section(
        'aspetto',
        'Aspetto',
        choice(
          'Tema',
          THEMES,
          (t) => LABELS.theme[t],
          s.appearance.theme,
          (v) => set({ appearance: { theme: v } }, `[data-setting="theme"][data-value="${v}"]`),
          'theme',
        ),
        choice(
          'Colore d’accento',
          ACCENTS,
          (a) => LABELS.accent[a],
          s.appearance.accent,
          (v) => set({ appearance: { accent: v } }, `[data-setting="accent"][data-value="${v}"]`),
          'accent',
        ),
        choice(
          'Dimensione del testo',
          TEXT_SIZES,
          (t) => LABELS.textSize[t],
          s.appearance.textSize,
          (v) =>
            set({ appearance: { textSize: v } }, `[data-setting="textSize"][data-value="${v}"]`),
          'textSize',
        ),
        toggle(
          'Animazioni',
          s.appearance.motion,
          (v) => set({ appearance: { motion: v } }, '[data-setting="motion"]'),
          'motion',
          'Disattivandole, le transizioni diventano istantanee.',
        ),
      ),
      section(
        'lettura',
        'Lettura',
        toggle(
          'Pinyin',
          s.reading.pinyin,
          (v) => set({ reading: { pinyin: v } }, '[data-setting="pinyin"]'),
          'pinyin',
          'Predefinito all’apertura; si cambia in ogni momento anche dal pulsante in alto.',
        ),
        choice(
          'Dimensione della trascrizione',
          TRANSCRIPT_SIZES,
          (t) => LABELS.transcriptSize[t],
          s.reading.transcriptSize,
          (v) =>
            set(
              { reading: { transcriptSize: v } },
              `[data-setting="transcriptSize"][data-value="${v}"]`,
            ),
          'transcriptSize',
        ),
        choice(
          'Velocità di riproduzione',
          RATES,
          (r) => `${r}×`,
          s.reading.rate,
          (v) => set({ reading: { rate: v } }, `[data-setting="rate"][data-value="${v}"]`),
          'rate',
        ),
      ),
      section(
        'contenuti',
        'Contenuti',
        multi(
          'Tipologie nel feed',
          CONTENT_TYPES,
          (t) => TYPE_LABELS[t],
          s.content.types,
          (t) => {
            const on = s.content.types.includes(t);
            const types = on ? s.content.types.filter((x) => x !== t) : [...s.content.types, t];
            if (!types.length) {
              status = 'Lascia attiva almeno una tipologia.';
              return render(`[data-setting="types"][data-value="${t}"]`);
            }
            set({ content: { types } }, `[data-setting="types"][data-value="${t}"]`);
          },
          'types',
          'Le tipologie disattivate spariscono dal feed (le fonti restano).',
        ),
        multi(
          'Interessi',
          INTERESTS,
          (i) => i[0].toUpperCase() + i.slice(1),
          s.content.interests,
          (i) => {
            const on = s.content.interests.includes(i);
            const interests = on
              ? s.content.interests.filter((x) => x !== i)
              : [...s.content.interests, i];
            set({ content: { interests } }, `[data-setting="interests"][data-value="${i}"]`);
          },
          'interests',
          'Salvati con le impostazioni: i consigli che li useranno arrivano in una parte successiva.',
        ),
      ),
      sourcesSection(),
      dataSection(),
    );
    const live = h('p', 'gloss', status, { role: 'status', 'data-testid': 'settings-status' });
    host.replaceChildren(root, live);
    if (focusSelector) host.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  function sourcesSection() {
    const ul = h('ul', 'lib-list', null, { 'data-testid': 'settings-sources' });
    for (const src of feedStore.data.sources) {
      const li = h('li', 'lib-card');
      li.append(h('p', 'lib-note', src.title), h('p', 'gloss', src.url));
      const row = h('div', 'lib-actions');
      const t = h('button', 'btn btn-secondary', src.enabled ? 'Disattiva' : 'Attiva', {
        type: 'button',
      });
      t.setAttribute('aria-label', `${src.enabled ? 'Disattiva' : 'Attiva'} la fonte ${src.title}`);
      t.dataset.key = `src-${src.id}`;
      t.addEventListener('click', () => {
        setSourceEnabled(feedStore, src.id, !src.enabled);
        onFeedChange?.();
        render(`[data-key="src-${src.id}"]`);
      });
      row.append(t);
      if (confirmRemove === src.id) {
        const yes = h('button', 'btn btn-primary', 'Conferma: rimuovi', { type: 'button' });
        yes.addEventListener('click', () => {
          removeSource(feedStore, src.id);
          confirmRemove = null;
          status = 'Fonte rimossa.';
          onFeedChange?.();
          render();
        });
        const no = h('button', 'btn btn-secondary', 'Annulla', { type: 'button' });
        no.addEventListener(
          'click',
          () => ((confirmRemove = null), render(`[data-key="rm-${src.id}"]`)),
        );
        row.append(yes, no);
      } else {
        const rm = h('button', 'btn btn-secondary', 'Rimuovi', { type: 'button' });
        rm.setAttribute('aria-label', `Rimuovi la fonte ${src.title}`);
        rm.dataset.key = `rm-${src.id}`;
        rm.addEventListener(
          'click',
          () => ((confirmRemove = src.id), render(`[data-key="rm-${src.id}"]`)),
        );
        row.append(rm);
      }
      li.append(row);
      ul.append(li);
    }
    const add = h('a', 'btn btn-secondary', 'Aggiungi una fonte o un link dal Feed', {
      href: '#feed',
    });
    add.dataset.go = 'feed';
    const info = feedStore.data.sources.length
      ? ul
      : h('p', 'gloss', 'Nessuna fonte: aggiungine una dal Feed (RSS) o inserisci un link.');
    return section('fonti', 'Fonti', info, add);
  }

  function dataSection() {
    const exp = h('button', 'btn btn-primary', 'Esporta backup (JSON)', { type: 'button' });
    exp.dataset.key = 'export';
    exp.addEventListener('click', async () => {
      try {
        const text = JSON.stringify(createBackup(storage), null, 2);
        const how = await saveTextFile(win, backupFileName(), text);
        status = how === 'share' ? 'Backup pronto: scegli dove salvarlo.' : 'Backup scaricato.';
      } catch (err) {
        status = `Esportazione non riuscita: ${err.message}`;
      }
      render('[data-key="export"]');
    });
    const file = h('input', null, null, {
      type: 'file',
      accept: 'application/json,.json',
      'data-testid': 'import-input',
    });
    file.id = 'set-import';
    const modeSel = h('select', null, null, { id: 'set-import-mode' });
    modeSel.append(
      new win.Option('Sostituisci i dati di questo dispositivo', 'replace'),
      new win.Option('Unisci ai dati esistenti', 'merge'),
    );
    modeSel.value = importMode;
    modeSel.addEventListener('change', () => (importMode = modeSel.value));
    const imp = h('button', 'btn btn-secondary', 'Importa backup', { type: 'button' });
    imp.dataset.key = 'import';
    imp.addEventListener('click', async () => {
      const f = file.files?.[0];
      if (!f) {
        status = 'Scegli prima un file di backup.';
        return render('[data-key="import"]');
      }
      const parsed = parseBackup(await f.text());
      if (!parsed.ok) {
        status = `Importazione annullata: ${parsed.error}`;
        return render('[data-key="import"]');
      }
      const { counts } = applyBackup(storage, parsed.backup, importMode);
      status = `Importato: ${counts.saves} salvati, ${counts.drafts} bozze, ${counts.collections} cartelle, ${counts.sources} fonti.`;
      onRestored?.(status);
      render('[data-key="import"]');
    });
    const reset = h('button', 'btn btn-secondary', 'Ripristina le impostazioni predefinite', {
      type: 'button',
    });
    reset.addEventListener('click', () => {
      settings.reset();
      status = 'Impostazioni ripristinate.';
      render();
    });
    const where = h(
      'p',
      'gloss',
      remote.available() ? 'Le impostazioni sono salvate anche nel database.' : remote.reason(),
      { 'data-testid': 'sync-note' },
    );
    const f1 = h('div', 'lib-field');
    f1.append(h('label', null, 'File di backup', { for: 'set-import' }), file);
    const f2 = h('div', 'lib-field');
    f2.append(h('label', null, 'Modalità di importazione', { for: 'set-import-mode' }), modeSel);
    return section(
      'dati',
      'Dati',
      h(
        'p',
        'gloss',
        'Il backup contiene salvati, bozze, cartelle, fonti, impostazioni e preferenze. Nessuna chiave o password.',
      ),
      exp,
      f1,
      f2,
      imp,
      reset,
      where,
    );
  }

  render();
  return { render };
}
