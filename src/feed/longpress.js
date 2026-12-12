// Pressione lunga: logica pura (timer e orologio iniettabili, nessun DOM), collegata ai pointer event da src/feed/ui.js.
// Parte con il dito/puntatore giù, scatta dopo `delay` ms se non ci si è mossi oltre `tolerance` px (altrimenti è uno scorrimento),
// e fa ignorare il «click» che segue il rilascio (altrimenti la card si aprirebbe). Non è l'unico modo di arrivare al foglio:
// la pressione lunga non è accessibile da sola, quindi ci sono anche il pulsante «Salva in una cartella» e il menu contestuale
// da tastiera (src/feed/ui.js).
export const LONG_PRESS_MS = 500;
export const MOVE_TOLERANCE = 10; // px
const SUPPRESS_CLICK_MS = 800;

export function createLongPress({
  onLongPress,
  delay = LONG_PRESS_MS,
  tolerance = MOVE_TOLERANCE,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
  now = () => Date.now(),
}) {
  let timer = null;
  let origin = null;
  let suppressUntil = 0;
  const stop = () => {
    if (timer != null) clearTimer(timer);
    timer = null;
    origin = null;
  };
  return {
    /** Puntatore giù. Solo il pulsante principale. */
    down({ x, y, target = null, button = 0, isPrimary = true }) {
      stop();
      if (button !== 0 || !isPrimary) return;
      origin = { x, y };
      timer = setTimer(() => {
        timer = null;
        origin = null;
        suppressUntil = now() + SUPPRESS_CLICK_MS;
        onLongPress(target);
      }, delay);
    },
    /** Puntatore mosso: oltre la tolleranza è uno scorrimento o un trascinamento, non una pressione lunga. */
    move({ x, y }) {
      if (!origin) return;
      if (Math.hypot(x - origin.x, y - origin.y) > tolerance) stop();
    },
    up: stop,
    cancel: stop,
    get pending() {
      return timer != null;
    },
    /** `true` (una volta sola) se il click appena arrivato segue una pressione lunga e va ignorato. */
    consumeClick() {
      if (now() < suppressUntil) {
        suppressUntil = 0;
        return true;
      }
      return false;
    },
  };
}
