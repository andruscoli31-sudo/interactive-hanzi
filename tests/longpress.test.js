import { describe, it, expect } from 'vitest';
import { createLongPress, LONG_PRESS_MS, MOVE_TOLERANCE } from '../src/feed/longpress.js';

// Orologio e timer finti: nessuna attesa reale.
function rig() {
  let t = 0;
  const timers = [];
  const fired = [];
  const lp = createLongPress({
    onLongPress: (target) => fired.push(target),
    setTimer: (fn, ms) => {
      const x = { fn, at: t + ms, live: true };
      timers.push(x);
      return x;
    },
    clearTimer: (x) => (x.live = false),
    now: () => t,
  });
  const advance = (ms) => {
    t += ms;
    for (const x of timers) if (x.live && x.at <= t) ((x.live = false), x.fn());
  };
  return { lp, fired, advance };
}

describe('pressione lunga', () => {
  it('scatta dopo 500 ms con il bersaglio', () => {
    const { lp, fired, advance } = rig();
    lp.down({ x: 10, y: 10, target: 'card-1' });
    advance(LONG_PRESS_MS - 1);
    expect(fired).toEqual([]);
    advance(1);
    expect(fired).toEqual(['card-1']);
  });

  it('un tocco breve non scatta e il click resta valido', () => {
    const { lp, fired, advance } = rig();
    lp.down({ x: 0, y: 0, target: 'a' });
    advance(200);
    lp.up();
    advance(1000);
    expect(fired).toEqual([]);
    expect(lp.consumeClick()).toBe(false);
  });

  it('oltre la tolleranza (scorrimento) annulla; dentro la tolleranza no', () => {
    const a = rig();
    a.lp.down({ x: 0, y: 0, target: 'a' });
    a.lp.move({ x: 0, y: MOVE_TOLERANCE + 1 });
    a.advance(1000);
    expect(a.fired).toEqual([]);
    const b = rig();
    b.lp.down({ x: 0, y: 0, target: 'b' });
    b.lp.move({ x: 3, y: 4 });
    b.advance(LONG_PRESS_MS);
    expect(b.fired).toEqual(['b']);
  });

  it('dopo lo scatto il click successivo si ignora, una volta sola', () => {
    const { lp, advance } = rig();
    lp.down({ x: 0, y: 0, target: 'a' });
    advance(LONG_PRESS_MS);
    lp.up();
    expect(lp.consumeClick()).toBe(true);
    expect(lp.consumeClick()).toBe(false);
  });

  it('un click arrivato molto dopo non è ignorato', () => {
    const { lp, advance } = rig();
    lp.down({ x: 0, y: 0, target: 'a' });
    advance(LONG_PRESS_MS);
    advance(5000);
    expect(lp.consumeClick()).toBe(false);
  });

  it('solo il pulsante principale; cancel() ferma', () => {
    const a = rig();
    a.lp.down({ x: 0, y: 0, target: 'a', button: 2 });
    a.lp.down({ x: 0, y: 0, target: 'a', isPrimary: false });
    a.advance(1000);
    expect(a.fired).toEqual([]);
    const b = rig();
    b.lp.down({ x: 0, y: 0, target: 'b' });
    expect(b.lp.pending).toBe(true);
    b.lp.cancel();
    b.advance(1000);
    expect(b.fired).toEqual([]);
    expect(b.lp.pending).toBe(false);
  });

  it('una nuova pressione sostituisce quella in corso', () => {
    const { lp, fired, advance } = rig();
    lp.down({ x: 0, y: 0, target: 'a' });
    advance(300);
    lp.down({ x: 0, y: 0, target: 'b' });
    advance(300);
    expect(fired).toEqual([]);
    advance(200);
    expect(fired).toEqual(['b']);
  });
});
