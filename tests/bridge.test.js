import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseDictionary } from '../src/dict/dictionary.js';
import {
  BRIDGE_KEY,
  BRIDGE_TTL_MS,
  bridgeFocus,
  consumeBridge,
  bridgeEntry,
} from '../src/bridge.js';

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    has: (k) => m.has(k),
  };
};
const key = (o) => memory({ [BRIDGE_KEY]: JSON.stringify(o) });
const NOW = 1_800_000_000_000;

describe('ponte da Hanzi SRS', () => {
  it('?q= ha la precedenza e viene decodificato', () => {
    const storage = key({ v: 1, focus: '猫', ts: NOW });
    expect(bridgeFocus({ search: '?q=%E5%96%9C%E6%AC%A2', storage, now: NOW })).toBe('喜欢');
  });
  it('senza ?q= usa la chiave recente con v:1', () => {
    expect(
      bridgeFocus({ search: '', storage: key({ v: 1, focus: '猫', ts: NOW - 1000 }), now: NOW }),
    ).toBe('猫');
  });
  it('chiave scaduta, di versione diversa, dal futuro o illeggibile: nessuna parola', () => {
    expect(
      bridgeFocus({ storage: key({ v: 1, focus: '猫', ts: NOW - BRIDGE_TTL_MS }), now: NOW }),
    ).toBe('');
    expect(bridgeFocus({ storage: key({ v: 2, focus: '猫', ts: NOW }), now: NOW })).toBe('');
    expect(bridgeFocus({ storage: key({ v: 1, focus: '猫', ts: NOW + 5000 }), now: NOW })).toBe('');
    expect(bridgeFocus({ storage: memory({ [BRIDGE_KEY]: '{rotto' }), now: NOW })).toBe('');
  });
  it('accetta solo caratteri cinesi (al massimo 12): niente testo o markup', () => {
    expect(bridgeFocus({ search: '?q=<img src=x>', now: NOW })).toBe('');
    expect(bridgeFocus({ search: '?q=hello', now: NOW })).toBe('');
    expect(bridgeFocus({ search: `?q=${'猫'.repeat(13)}`, now: NOW })).toBe('');
    expect(bridgeFocus({ storage: key({ v: 1, focus: 'abc', ts: NOW }), now: NOW })).toBe('');
  });
  it('senza archiviazione o con archiviazione che dà errore non si rompe', () => {
    const broken = {
      getItem: () => {
        throw new Error('negato');
      },
      removeItem: () => {
        throw new Error('negato');
      },
    };
    expect(bridgeFocus({ now: NOW })).toBe('');
    expect(bridgeFocus({ storage: broken, now: NOW })).toBe('');
    expect(() => consumeBridge(broken)).not.toThrow();
    expect(() => consumeBridge(undefined)).not.toThrow();
  });
  it('consumeBridge toglie la chiave', () => {
    const storage = key({ v: 1, focus: '猫', ts: NOW });
    consumeBridge(storage);
    expect(storage.has(BRIDGE_KEY)).toBe(false);
  });
  it('scheda: pinyin e significati dal dizionario, al massimo 3 per lettura', () => {
    const dict = parseDictionary(readFileSync('src/dict/cedict.tsv', 'utf8'));
    const e = bridgeEntry(dict, '银行');
    expect(e.word).toBe('银行');
    expect(e.readings[0].pinyin).toBe('yínháng');
    expect(e.readings[0].defs[0]).toBe('bank');
    expect(bridgeEntry(dict, '行').readings.every((r) => r.defs.length <= 3)).toBe(true);
  });
  it('senza dizionario: solo la parola, nessuna lettura inventata', () => {
    expect(bridgeEntry(null, '猫')).toEqual({ word: '猫', readings: [] });
  });
});
