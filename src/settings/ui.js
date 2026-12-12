// Vista Impostazioni: Aspetto, Lettura, Contenuti, Fonti, Dati. Ogni controllo scrive in `settings`
// (che salva nel dispositivo) e l'app applica subito l'effetto (src/app.js). Test e2e: tests/e2e/settings.e2e.cjs.
import {
  THEMES,
  ACCENTS,
  TEXT_SIZES,
  TRANSCRIPT_SIZES,
  RATES,
  CONTENT_TYPES,
  COOLDOWN_CHOICES,
  INTERESTS,
  LABELS,
} from './settings.js';
import { TYPE_LABELS, removeSource, setSourceEnabled } from '../feed/store.js';
import { createBackup, backupFileName, parseBackup, applyBackup } from './backup.js';
import { saveStoredConfig, readStoredConfig } from '../config-store.js';
import { saveTextFile } from '../platform.js';
import { createTodoStore, formatDay } from './todos.js';
import { TODO_SEEDS } from './todo-seeds.js';

export function initSettingsView({
  doc,
  win,
  host,
  settings,
  feedStore,
  storage,
  remote,
  account = null,
  offline = null,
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

  const choice = (legend, options, labelOf, value, onPick, name, hint) => {
    const fs = h('fieldset', 'set-group');
    fs.append(h('legend', null, legend));
    if (hint) fs.append(h('p', 'gloss', hint));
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
        choice(
          'Raffreddamento dei contenuti aperti',
          COOLDOWN_CHOICES,
          (n) => `${n} giorni`,
          s.content.cooldownDays,
          (v) =>
            set({ content: { cooldownDays: v } }, `[data-setting="cooldown"][data-value="${v}"]`),
          'cooldown',
          'Un contenuto che hai aperto esce dal Feed e va in «Recenti»; dopo questo periodo può tornare in coda al Feed.',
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
      ...(offline ? [offlineSection()] : []),
      ...(account ? [accountSection()] : []),
      dataSection(),
      todosSection(),
    );
    const live = h('p', 'gloss', status, { role: 'status', 'data-testid': 'settings-status' });
    host.replaceChildren(root, live);
    if (focusSelector) host.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  // ───────── Dettagli da affinare: attività a carico dell'utente, solo sul dispositivo ─────────
  const todos = createTodoStore(storage, TODO_SEEDS);
  let todoConfirm = null; // id della voce di cui si chiede conferma di eliminazione
  let todoMessage = '';
  function todosSection() {
    const list = h('ul', 'lib-list', null, { 'data-testid': 'todo-list' });
    const items = todos.list();
    for (const t of items) {
      const open = todos.isOpen(t.id);
      const li = h('li', 'lib-card todo', null, { 'data-todo': t.id });
      const head = h('div', 'todo-head');
      const titles = h('div', 'todo-titles');
      titles.append(
        h('strong', null, t.title),
        h('span', 'timestamp', `Creata il ${formatDay(t.created)}`, { 'data-testid': 'todo-date' }),
      );
      const more = h('button', 'btn btn-secondary', 'Dettagli', {
        type: 'button',
        'aria-expanded': String(open),
        'aria-controls': `todo-${t.id}`,
        'data-todo-toggle': t.id,
      });
      more.addEventListener('click', () => {
        todos.toggle(t.id);
        render(`[data-todo-toggle="${t.id}"]`);
      });
      const trash = h('button', 'btn btn-secondary todo-trash', null, {
        type: 'button',
        'aria-label': `Elimina «${t.title}» (da fare solo se è completata)`,
        'data-todo-delete': t.id,
      });
      trash.innerHTML =
        '<svg class="icon icon--sm" aria-hidden="true"><use href="src/design/icons.svg#trash"/></svg>';
      trash.addEventListener('click', () => {
        todoConfirm = t.id;
        render(`[data-todo-confirm="${t.id}"]`);
      });
      head.append(titles, more, trash);
      li.append(head);
      if (todoConfirm === t.id) {
        const box = h('div', 'todo-confirm', null, {
          role: 'group',
          'aria-label': 'Conferma eliminazione',
        });
        const yes = h('button', 'btn btn-primary', 'Sì, è completata: elimina', {
          type: 'button',
          'data-todo-confirm': t.id,
        });
        yes.addEventListener('click', () => {
          todos.remove(t.id);
          todoConfirm = null;
          todoMessage = `«${t.title}» eliminata.`;
          render('[data-testid="todo-list"], [data-testid="todo-empty"]');
        });
        const no = h('button', 'btn btn-secondary', 'Annulla', { type: 'button' });
        no.addEventListener('click', () => {
          todoConfirm = null;
          render(`[data-todo-delete="${t.id}"]`);
        });
        box.append(
          h('span', null, `Eliminare «${t.title}»? Fallo solo se l'hai completata.`),
          yes,
          no,
        );
        li.append(box);
      }
      const body = h('div', 'todo-body', null, { id: `todo-${t.id}`, 'data-testid': 'todo-body' });
      body.hidden = !open;
      const steps = h('ol', 'todo-steps');
      for (const st of t.steps) {
        const step = h('li');
        step.append(h('span', null, st.text));
        if (st.cmd) {
          const pre = h('pre', 'todo-cmd', null, {
            tabindex: '0',
            'aria-label': 'Comando da copiare',
          });
          pre.append(h('code', null, st.cmd));
          const copy = h('button', 'btn btn-secondary', 'Copia comando', {
            type: 'button',
            'aria-label': `Copia comando: ${st.cmd.slice(0, 40)}`,
            'data-todo-copy': '',
          });
          copy.addEventListener('click', async () => {
            let ok = false;
            try {
              await win.navigator.clipboard.writeText(st.cmd);
              ok = true;
            } catch {
              // senza permesso degli appunti: il comando resta selezionabile nel riquadro
            }
            todoMessage = ok
              ? 'Comando copiato.'
              : 'Non riesco a copiare: seleziona il comando e copialo a mano.';
            live.textContent = todoMessage;
          });
          step.append(pre, copy);
        }
        steps.append(step);
      }
      body.append(steps);
      li.append(body);
      list.append(li);
    }
    const live = h('p', 'visually-hidden', todoMessage, { role: 'status' });
    todoMessage = '';
    const sec = section(
      'dettagli',
      'Dettagli da affinare',
      h(
        'p',
        'gloss',
        'Cose da fare a mano, fuori dall’app. Restano solo su questo dispositivo. Elimina una voce quando l’hai completata.',
      ),
      items.length
        ? list
        : h('p', 'gloss', 'Nessuna attività in sospeso.', { 'data-testid': 'todo-empty' }),
      live,
    );
    return sec;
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

  // ───────── Uso offline ─────────
  function offlineSection() {
    const st = offline.state();
    const kids = [];
    if (st.native) {
      kids.push(
        h(
          'p',
          'gloss',
          'Questa app Android contiene già tutti i file (dizionario compreso): funziona senza rete. Servono la rete solo i siti del Feed, YouTube e la sincronizzazione.',
          {
            'data-testid': 'offline-note',
          },
        ),
      );
      return section('offline', 'Uso offline', ...kids);
    }
    if (!st.supported) {
      kids.push(
        h(
          'p',
          'gloss',
          'Questo browser non permette l’uso offline: serve la rete per aprire l’app.',
          { 'data-testid': 'offline-note' },
        ),
      );
      return section('offline', 'Uso offline', ...kids);
    }
    const info = h('p', 'gloss', 'Controllo lo stato…', { 'data-testid': 'offline-status' });
    const store = h('p', 'gloss', '', { 'data-testid': 'offline-storage' });
    const bar = h('progress', null, null, { max: '100', 'aria-label': 'Avanzamento del download' });
    bar.hidden = !st.progress;
    if (st.progress) bar.value = Math.round((st.progress.done / st.progress.total) * 100);
    const live = h('p', 'gloss', st.message, { role: 'status', 'data-testid': 'offline-message' });
    const prep = h('button', 'btn btn-primary', 'Prepara per l’uso offline', { type: 'button' });
    prep.dataset.key = 'offline-prepare';
    prep.disabled = Boolean(st.progress);
    prep.addEventListener('click', () => {
      offline.prepare();
      render('[data-key="offline-prepare"]');
    });
    const clr = h('button', 'btn btn-secondary', 'Libera lo spazio (svuota la cache)', {
      type: 'button',
    });
    clr.dataset.key = 'offline-clear';
    clr.addEventListener('click', () => {
      offline.clear();
      render('[data-key="offline-clear"]');
    });
    offline.status().then((s) => {
      if (!s?.version) {
        info.textContent =
          'Il servizio offline non è ancora attivo (si attiva dopo il primo avvio con la rete e un ricaricamento).';
        return;
      }
      const mb = (b) => `${(b / 1048576).toFixed(1).replace('.', ',')} MB`;
      info.textContent = `Salvati offline: app ${s.core}/${s.coreTotal} file, dizionario e librerie ${s.heavy}/${s.heavyTotal}, caratteri ${s.fonts}/${s.fontsTotal}.${
        s.bytes ? ` Download completo ≈ ${mb(s.bytes.core + s.bytes.heavy + s.bytes.fonts)}.` : ''
      }`;
    });
    offline.storageEstimate().then((e) => {
      if (e)
        store.textContent = `Spazio usato dall’app su questo dispositivo: ${(e.usage / 1048576).toFixed(1).replace('.', ',')} MB.`;
    });
    kids.push(
      h(
        'p',
        'gloss',
        'Senza rete funzionano: lettore, dizionario, parole e frasi salvate, cartelle, bozze e impostazioni. Servono la rete: siti del Feed, YouTube e sincronizzazione (riparte da sola al ritorno della rete).',
      ),
      info,
      store,
      bar,
      live,
      h('div', 'lib-actions'),
    );
    kids.at(-1).append(prep, clr);
    return section('offline', 'Uso offline', ...kids);
  }

  // ───────── Account e sincronizzazione ─────────
  let accountShowReset = false; // «Password dimenticata?» aperto o chiuso (sopravvive ai ridisegni)
  function accountSection() {
    const { auth, sync } = account;
    const st = sync.status();
    const kids = [];
    const busy = async (msg, fn, key) => {
      status = msg;
      render(key);
      try {
        status = await fn();
      } catch (e) {
        status = e.message;
      }
      render(key);
    };
    // Modulo «nuova password»: serve sia dopo il link di recupero sia con account già connesso.
    const newPasswordForm = (label) => {
      const form = h('form', 'lib-form');
      const p1 = h('input', null, null, {
        type: 'password',
        autocomplete: 'new-password',
        minlength: '8',
        required: '',
      });
      const p2 = h('input', null, null, {
        type: 'password',
        autocomplete: 'new-password',
        minlength: '8',
        required: '',
      });
      p1.id = 'acc-newpw';
      p2.id = 'acc-newpw2';
      const f1 = h('div', 'lib-field');
      f1.append(h('label', null, 'Nuova password (almeno 8 caratteri)', { for: 'acc-newpw' }), p1);
      const f2 = h('div', 'lib-field');
      f2.append(h('label', null, 'Ripeti la nuova password', { for: 'acc-newpw2' }), p2);
      form.append(f1, f2, h('button', 'btn btn-primary', label, { type: 'submit' }));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (p1.value !== p2.value) {
          status = 'Le due password non coincidono.';
          render();
          return;
        }
        busy('Aggiornamento della password…', async () => {
          await auth.updatePassword(p1.value);
          return 'Password aggiornata. Ora puoi accedere con la nuova password.';
        });
      });
      return form;
    };
    // Modulo «Password dimenticata?»: chiede a Supabase il link di recupero, che torna a questa app.
    const resetForm = (prefill) => {
      const form = h('form', 'lib-form');
      const em = h('input', null, null, { type: 'email', autocomplete: 'username', required: '' });
      em.id = 'acc-reset-email';
      em.value = prefill || '';
      const f = h('div', 'lib-field');
      f.append(h('label', null, 'Email dell’account', { for: 'acc-reset-email' }), em);
      form.append(
        f,
        h('button', 'btn btn-secondary', 'Invia il link di recupero', { type: 'submit' }),
      );
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        busy('Invio del link…', async () => {
          await auth.requestReset(em.value.trim(), win.location.origin + win.location.pathname);
          return 'Se l’email è registrata, ti è arrivato il link: aprilo su questo dispositivo.';
        });
      });
      return form;
    };
    // Link di recupero appena aperto: l'unica cosa da fare è scegliere la nuova password.
    if (auth.isRecovering()) {
      kids.push(
        h('p', 'gloss', 'Hai aperto il link per reimpostare la password: scegli quella nuova.', {
          'data-testid': 'recovery-note',
        }),
        newPasswordForm('Salva la nuova password'),
      );
      return section('account', 'Account e sincronizzazione', ...kids);
    }
    // Chiave pubblica del progetto (anon/publishable): resta nel dispositivo; le chiavi segrete sono rifiutate.
    const keyForm = h('form', 'lib-form');
    const keyIn = h('input', null, null, {
      type: 'password',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: readStoredConfig(storage).anonKey
        ? '•••• chiave salvata ••••'
        : 'Incolla la chiave pubblica',
    });
    keyIn.id = 'acc-key';
    const kf = h('div', 'lib-field');
    kf.append(
      h('label', null, 'Chiave pubblica del progetto (anon o publishable)', { for: 'acc-key' }),
      keyIn,
    );
    const keyBtn = h('button', 'btn btn-secondary', 'Salva la chiave', { type: 'submit' });
    keyForm.append(kf, keyBtn);
    keyForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = saveStoredConfig(storage, keyIn.value);
      if (!r.ok) {
        status = r.error;
        render();
        return;
      }
      status = 'Chiave salvata. Ricarico l’app…';
      render();
      win.location.reload();
    });
    if (!st.configured) {
      kids.push(
        h(
          'p',
          'gloss',
          'I siti del Feed, l’accesso e la sincronizzazione richiedono la chiave pubblica del progetto Supabase (Project Settings › API Keys). Non incollare mai la chiave «secret» o «service_role». I dati restano su questo dispositivo.',
          { 'data-testid': 'account-note' },
        ),
        keyForm,
      );
    } else if (!st.signedIn) {
      const form = h('form', 'lib-form');
      const email = h('input', null, null, {
        type: 'email',
        autocomplete: 'username',
        required: '',
      });
      const pw = h('input', null, null, {
        type: 'password',
        autocomplete: 'current-password',
        required: '',
      });
      const f1 = h('div', 'lib-field');
      email.id = 'acc-email';
      pw.id = 'acc-pw';
      f1.append(h('label', null, 'Email', { for: 'acc-email' }), email);
      const f2 = h('div', 'lib-field');
      f2.append(h('label', null, 'Password', { for: 'acc-pw' }), pw);
      const go = h('button', 'btn btn-primary', 'Accedi', { type: 'submit' });
      form.append(f1, f2, go);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        busy('Accesso in corso…', async () => {
          await auth.signIn(email.value.trim(), pw.value);
          sync.run();
          return 'Accesso eseguito. Sincronizzazione avviata.';
        });
      });
      const forgot = h('button', 'btn btn-secondary', 'Password dimenticata?', { type: 'button' });
      forgot.dataset.key = 'forgot-password';
      forgot.addEventListener('click', () => {
        accountShowReset = !accountShowReset;
        render('[data-key="forgot-password"]');
      });
      kids.push(
        h(
          'p',
          'gloss',
          'Accedi con lo stesso account di Hanzi SRS per avere gli stessi dati su ogni dispositivo. La password non viene salvata.',
        ),
        form,
        forgot,
      );
      if (accountShowReset) kids.push(resetForm(email.value.trim()));
    } else {
      kids.push(
        h('p', null, `Connesso come ${st.email || 'utente'}.`, { 'data-testid': 'account-email' }),
      );
      kids.push(h('h3', null, 'Cambia password'), newPasswordForm('Cambia password'));
      const when = st.lastAt ? new Date(st.lastAt).toLocaleString('it-IT') : 'mai';
      kids.push(
        h(
          'p',
          'gloss',
          st.running ? 'Sincronizzazione in corso…' : `Ultima sincronizzazione: ${when}.`,
          { 'data-testid': 'sync-last' },
        ),
      );
      if (st.lastError)
        kids.push(
          h('p', 'gloss', `Errore: ${st.lastError}`, {
            role: 'alert',
            'data-testid': 'sync-error',
          }),
        );
      if (st.conflicts)
        kids.push(
          h('p', 'gloss', `Conflitti risolti con «vince l’ultima modifica»: ${st.conflicts}.`),
        );
      const row = h('div', 'lib-actions');
      const now = h('button', 'btn btn-primary', 'Sincronizza ora', { type: 'button' });
      now.dataset.key = 'sync-now';
      now.addEventListener('click', () =>
        busy(
          'Sincronizzazione in corso…',
          async () => {
            const r = await sync.run();
            return r?.errors?.length
              ? 'Sincronizzazione non riuscita.'
              : `Sincronizzazione completata (${r?.pushed ?? 0} inviati, ${r?.pulled ?? 0} ricevuti).`;
          },
          '[data-key="sync-now"]',
        ),
      );
      const imp = h('button', 'btn btn-secondary', 'Importa da Hanzi SRS', { type: 'button' });
      imp.dataset.key = 'import-hanzi';
      imp.addEventListener('click', () =>
        busy(
          'Importazione in corso…',
          async () => {
            const r = await sync.importFromHanzi();
            return `Importate ${r.words} parole e ${r.drafts} bozze da Hanzi SRS (${r.linked} già presenti, collegate).`;
          },
          '[data-key="import-hanzi"]',
        ),
      );
      const out = h('button', 'btn btn-secondary', 'Esci', { type: 'button' });
      out.dataset.key = 'sign-out';
      out.addEventListener('click', () => {
        auth.signOut();
        status = 'Disconnesso. I dati restano su questo dispositivo.';
        render();
      });
      row.append(now, imp, out);
      kids.push(row);
      kids.push(
        h(
          'p',
          'gloss',
          'Lo stato di ripasso resta in Hanzi SRS. Qui si sincronizzano parole, frasi, cartelle e bozze.',
        ),
      );
    }
    if (st.configured) {
      const d = h('details', 'feed-howto');
      d.append(h('summary', null, 'Cambia la chiave pubblica'), keyForm);
      kids.push(d);
    }
    return section('account', 'Account e sincronizzazione', ...kids);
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
