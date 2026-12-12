// Foglio «Salva in una cartella» (pin): si apre dal basso con la pressione lunga su una card, dal pulsante della card o dal menu
// contestuale da tastiera. Elenco delle cartelle (con conteggio dei pin e «Già qui» dove il contenuto c'è già), «+ Crea cartella»
// (nome → cartella e pin in un solo passo). Dialogo modale: il focus resta dentro (Tab/Maiusc+Tab), Esc o tocco sul velo lo chiudono,
// il focus torna a chi l'ha aperto. Nessun accesso all'archivio: tutto passa da `pins` (vedi src/app.js).
const plural = (n) => (n === 1 ? '1 pin' : `${n} pin`);

/**
 * @param pins { folders(card) → [{id, name, path, depth, pins, has}], pin(card, folderId) → {status, path},
 *               create(card, name) → {path} }  (lanciano Error con messaggio italiano)
 * @param onSaved ({card, path, status}) dopo un salvataggio riuscito (il Feed si ridisegna, compare la conferma)
 */
export function createPinSheet({ doc, pins, say = () => {}, onSaved = () => {} }) {
  const root = doc.createElement('div');
  root.className = 'pin-layer';
  root.hidden = true;
  root.innerHTML = `
    <div class="pin-scrim" data-pin-close></div>
    <section class="pin-sheet" role="dialog" aria-modal="true" aria-labelledby="pin-title" tabindex="-1" data-testid="pin-sheet">
      <h2 class="title" id="pin-title">Salva in una cartella</h2>
      <p class="gloss pin-item" data-pin-item></p>
      <ul class="pin-list" data-pin-list></ul>
      <p class="gloss" data-pin-empty hidden>Non hai ancora cartelle: creane una qui sotto.</p>
      <form class="pin-form" data-pin-form hidden novalidate>
        <label for="pin-name">Nome della nuova cartella</label>
        <input id="pin-name" name="name" type="text" maxlength="60" autocomplete="off" />
        <div class="pin-actions">
          <button class="btn btn-primary" type="submit">Crea e salva</button>
          <button class="btn btn-secondary" type="button" data-pin-cancel>Annulla</button>
        </div>
      </form>
      <p class="feed-error" role="alert" data-pin-error></p>
      <div class="pin-actions" data-pin-actions>
        <button class="btn btn-secondary" type="button" data-pin-new>+ Crea cartella</button>
        <button class="btn btn-secondary" type="button" data-pin-close>Chiudi</button>
      </div>
    </section>`;
  doc.body.append(root);
  const $ = (s) => root.querySelector(s);
  const dialog = $('[role=dialog]');
  let card = null;
  let returnFocus = null;

  const focusables = () =>
    [...dialog.querySelectorAll('button, input')].filter(
      (n) => !n.disabled && !n.closest('[hidden]'),
    );

  function renderList() {
    const rows = pins.folders(card);
    const list = $('[data-pin-list]');
    list.replaceChildren();
    $('[data-pin-empty]').hidden = rows.length > 0;
    for (const f of rows) {
      const li = doc.createElement('li');
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'pin-row';
      b.dataset.folderId = f.id;
      b.dataset.has = f.has ? '1' : '';
      b.style.setProperty('--depth', String(f.depth));
      const name = doc.createElement('span');
      name.className = 'pin-name';
      name.textContent = f.depth ? f.path : f.name;
      const meta = doc.createElement('span');
      meta.className = 'timestamp';
      meta.textContent = plural(f.pins);
      b.append(name, meta);
      if (f.has) {
        // Stato scritto e con icona, non solo colore.
        b.setAttribute('aria-disabled', 'true');
        const here = doc.createElement('span');
        here.className = 'pin-here';
        here.innerHTML =
          '<svg class="icon" aria-hidden="true"><use href="src/design/icons.svg#check" /></svg>';
        here.append('Già qui');
        b.append(here);
      }
      li.append(b);
      list.append(li);
    }
  }

  function showForm(on) {
    $('[data-pin-form]').hidden = !on;
    $('[data-pin-actions]').hidden = on;
    $('[data-pin-error]').textContent = '';
    if (on) $('#pin-name').focus();
    else $('[data-pin-new]').focus();
  }

  function open(c, { focusBack = null } = {}) {
    card = c;
    returnFocus = focusBack ?? doc.activeElement;
    $('[data-pin-item]').textContent = c.title;
    if (/^zh/.test(c.language ?? '')) $('[data-pin-item]').lang = c.language;
    else $('[data-pin-item]').removeAttribute('lang');
    $('#pin-name').value = '';
    $('[data-pin-form]').hidden = true;
    $('[data-pin-actions]').hidden = false;
    $('[data-pin-error]').textContent = '';
    renderList();
    root.hidden = false;
    (root.querySelector('.pin-row:not([aria-disabled]), [data-pin-new]') ?? dialog).focus();
    say('Salva in una cartella: scegli una cartella o creane una.');
  }

  function close() {
    if (root.hidden) return;
    root.hidden = true;
    const back = typeof returnFocus === 'function' ? returnFocus() : returnFocus;
    back?.focus?.();
    returnFocus = null;
    card = null;
  }

  function done(res) {
    const c = card;
    close();
    onSaved({ card: c, path: res.path, status: res.status });
  }

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-pin-close]')) return close();
    if (e.target.closest('[data-pin-new]')) return showForm(true);
    if (e.target.closest('[data-pin-cancel]')) return showForm(false);
    const row = e.target.closest('.pin-row');
    if (!row) return;
    const err = $('[data-pin-error]');
    err.textContent = '';
    if (row.getAttribute('aria-disabled') === 'true') {
      err.textContent = `È già in «${row.querySelector('.pin-name').textContent}»: nella stessa cartella non si aggiunge due volte.`;
      return;
    }
    try {
      const r = pins.pin(card, row.dataset.folderId);
      done({ status: r.status, path: r.path });
    } catch (ex) {
      err.textContent = ex.message;
    }
  });
  $('[data-pin-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('[data-pin-error]');
    err.textContent = '';
    try {
      const r = pins.create(card, $('#pin-name').value);
      done({ status: 'added', path: r.path });
    } catch (ex) {
      err.textContent = ex.message;
      $('#pin-name').focus();
    }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (!$('[data-pin-form]').hidden) showForm(false);
      else close();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = focusables();
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && (doc.activeElement === first || doc.activeElement === dialog)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && doc.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  return {
    open,
    close,
    get isOpen() {
      return !root.hidden;
    },
    get card() {
      return card;
    },
  };
}
