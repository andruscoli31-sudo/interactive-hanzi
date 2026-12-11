// Pannello «Nuova fonte RSS»: apertura, chiusura (Annulla, Esc o fonte aggiunta) e ritorno del focus al tasto che l'ha aperto
// (di norma il «+»). Nessun accesso al DOM globale: gli elementi arrivano da fuori, così la logica si prova con oggetti finti.
export function createSheet({ panel, primary, triggers, focusFirst }) {
  let opener = null;
  const show = (open) => {
    panel.hidden = !open;
    for (const t of triggers) t.setAttribute('aria-expanded', String(open));
  };
  return {
    get isOpen() {
      return !panel.hidden;
    },
    open(from = primary) {
      opener = from;
      show(true);
      focusFirst();
    },
    close() {
      if (panel.hidden) return;
      show(false);
      (opener ?? primary).focus();
      opener = null;
    },
    toggle(from = primary) {
      if (panel.hidden) this.open(from);
      else this.close();
    },
    /** Da collegare a keydown del pannello: Esc lo chiude. */
    onKey(e) {
      if (e.key !== 'Escape' || panel.hidden) return;
      e.preventDefault();
      this.close();
    },
  };
}
