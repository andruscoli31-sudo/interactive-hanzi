import { describe, it, expect } from 'vitest';
import { createOffline } from '../src/offline/offline.js';

function fakeWin({ online = true, sw = true } = {}) {
  const ev = {};
  const swEv = {};
  const posted = [];
  const reg = { listeners: {}, addEventListener: (t, f) => (reg.listeners[t] = f), waiting: null };
  const nav = {
    onLine: online,
    ...(sw
      ? {
          serviceWorker: {
            controller: { postMessage: (m) => posted.push(m) },
            addEventListener: (t, f) => (swEv[t] = f),
            register: async () => reg,
          },
        }
      : {}),
  };
  return {
    posted,
    swEv,
    reg,
    ev,
    win: {
      navigator: nav,
      addEventListener: (t, f) => (ev[t] = f),
      location: { reload: () => (ev.reloaded = true) },
      setTimeout: (f) => setTimeout(f, 1),
      clearTimeout,
    },
  };
}

describe('stato offline nell’app', () => {
  it('segue la rete e avvisa chi ascolta', () => {
    const f = fakeWin();
    const o = createOffline({ win: f.win });
    const seen = [];
    o.subscribe((s) => seen.push(s.online));
    f.ev.offline();
    f.ev.online();
    expect(seen).toEqual([false, true]);
  });
  it('l’app Android non registra nessun service worker', async () => {
    const f = fakeWin();
    const o = createOffline({ win: f.win, native: true });
    expect(await o.start()).toBe(false);
    expect(o.state()).toMatchObject({ native: true, supported: false });
  });
  it('un browser senza service worker lo dichiara', async () => {
    const o = createOffline({ win: fakeWin({ sw: false }).win });
    expect(o.state().supported).toBe(false);
    expect(await o.start()).toBe(false);
  });
  it('una nuova versione installata si segnala e si applica solo su richiesta', async () => {
    const f = fakeWin();
    const o = createOffline({ win: f.win });
    await o.start();
    const sent = [];
    const w = {
      state: 'installing',
      addEventListener: (t, fn) => (w.cb = fn),
      postMessage: (m) => sent.push(m),
    };
    f.reg.installing = w;
    f.reg.listeners.updatefound();
    w.state = 'installed';
    w.cb();
    expect(o.state().updateReady).toBe(true);
    expect(sent).toEqual([]); // niente sostituzione automatica
    o.applyUpdate();
    expect(sent).toEqual([{ type: 'SKIP_WAITING' }]);
    f.swEv.controllerchange();
    expect(f.ev.reloaded).toBe(true);
  });
  it('«Prepara»: avanzamento, fine e svuotamento', async () => {
    const f = fakeWin();
    const o = createOffline({ win: f.win });
    await o.start();
    expect(o.prepare()).toBe(true);
    expect(f.posted).toEqual([{ type: 'PREPARE' }]);
    f.swEv.message({ data: { type: 'PROGRESS', done: 5, total: 10 } });
    expect(o.state().progress).toEqual({ done: 5, total: 10 });
    f.swEv.message({ data: { type: 'PREPARED' } });
    expect(o.state().progress).toBeNull();
    expect(o.state().message).toMatch(/senza rete/);
    o.clear();
    expect(f.posted.at(-1)).toEqual({ type: 'CLEAR' });
  });
  it('«Prepara» senza rete non parte e lo spiega', async () => {
    const f = fakeWin({ online: false });
    const o = createOffline({ win: f.win });
    await o.start();
    expect(o.prepare()).toBe(false);
    expect(o.state().message).toMatch(/Serve la rete/);
    expect(f.posted).toEqual([]);
  });
  it('un errore del download resta visibile', async () => {
    const f = fakeWin();
    const o = createOffline({ win: f.win });
    await o.start();
    f.swEv.message({ data: { type: 'PREPARE_ERROR', message: 'x: 500' } });
    expect(o.state().message).toMatch(/non completato: x: 500/);
  });
});
