import { describe, it, expect, vi } from 'vitest';
import { isNativeApp, saveTextFile, openExternal } from '../src/platform.js';

const browserWin = () => {
  const clicked = [];
  const a = { click: () => clicked.push(a.download), remove: () => {}, set hidden(_) {} };
  return {
    clicked,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() },
    Blob: class {
      constructor(parts, opts) {
        this.parts = parts;
        this.type = opts.type;
      }
    },
    setTimeout: (fn) => fn(),
    open: vi.fn(),
    document: { createElement: () => a, body: { append: () => {} } },
  };
};
const nativeWin = (plugins) => ({
  Capacitor: { isNativePlatform: () => true, Plugins: plugins },
});

describe('piattaforma: browser e app Android', () => {
  it('riconosce l’app Android solo con Capacitor nativo', () => {
    expect(isNativeApp({})).toBe(false);
    expect(isNativeApp({ Capacitor: { isNativePlatform: () => false } })).toBe(false);
    expect(isNativeApp(nativeWin({}))).toBe(true);
  });
  it('nel browser il file si scarica con il nome indicato', async () => {
    const w = browserWin();
    expect(await saveTextFile(w, 'b.json', '{}')).toBe('download');
    expect(w.clicked).toEqual(['b.json']);
  });
  it('nell’app il file va nella cache e si apre la condivisione', async () => {
    const Filesystem = { writeFile: vi.fn(async () => ({ uri: 'file:///cache/b.json' })) };
    const Share = { share: vi.fn(async () => ({})) };
    expect(await saveTextFile(nativeWin({ Filesystem, Share }), 'b.json', '{"a":1}')).toBe('share');
    expect(Filesystem.writeFile).toHaveBeenCalledWith({
      path: 'b.json',
      data: '{"a":1}',
      directory: 'CACHE',
      encoding: 'utf8',
    });
    expect(Share.share).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'file:///cache/b.json' }),
    );
  });
  it('nell’app senza i plugin: errore chiaro in italiano', async () => {
    await expect(saveTextFile(nativeWin({}), 'b.json', '{}')).rejects.toThrow(/non disponibile/);
  });
  it('i collegamenti esterni: nuova scheda nel browser, browser di sistema nell’app', async () => {
    const w = browserWin();
    await openExternal(w, 'https://ex.cn/');
    expect(w.open).toHaveBeenCalledWith('https://ex.cn/', '_blank', 'noopener,noreferrer');
    const Browser = { open: vi.fn(async () => {}) };
    await openExternal(nativeWin({ Browser }), 'https://ex.cn/');
    expect(Browser.open).toHaveBeenCalledWith({ url: 'https://ex.cn/' });
  });
});
