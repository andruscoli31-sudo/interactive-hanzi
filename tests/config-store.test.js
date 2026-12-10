import { describe, it, expect } from 'vitest';
import {
  validatePublicKey,
  readStoredConfig,
  saveStoredConfig,
  CONFIG_KEY,
} from '../src/config-store.js';

const store = () => {
  const d = {};
  return {
    d,
    getItem: (k) => d[k] ?? null,
    setItem: (k, v) => (d[k] = v),
    removeItem: (k) => delete d[k],
  };
};
const jwt = (role) =>
  `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.firmaFirmaFirma123`;

describe('chiave pubblica inserita nell’app', () => {
  it('accetta publishable e anon', () => {
    expect(validatePublicKey('sb_publishable_AbCdEfGhIjKlMnOpQrSt').ok).toBe(true);
    expect(validatePublicKey(jwt('anon')).ok).toBe(true);
  });
  it('rifiuta chiavi segrete, service_role, vuote o malformate', () => {
    expect(validatePublicKey('sb_secret_AbCdEfGhIjKlMnOpQrStUv').error).toMatch(/SEGRETA/);
    expect(validatePublicKey(jwt('service_role')).error).toMatch(/service_role/);
    expect(validatePublicKey('').ok).toBe(false);
    expect(validatePublicKey('corta').ok).toBe(false);
    expect(validatePublicKey('con spazi dentro e simboli!!!!!!').ok).toBe(false);
  });
  it('salva, rilegge e cancella; una chiave segreta non viene mai scritta', () => {
    const st = store();
    expect(saveStoredConfig(st, 'sb_secret_AbCdEfGhIjKlMnOpQrStUv').ok).toBe(false);
    expect(st.d[CONFIG_KEY]).toBeUndefined();
    expect(saveStoredConfig(st, ' sb_publishable_AbCdEfGhIjKlMnOpQrSt ').ok).toBe(true);
    expect(readStoredConfig(st).anonKey).toBe('sb_publishable_AbCdEfGhIjKlMnOpQrSt');
    saveStoredConfig(st, '');
    expect(readStoredConfig(st)).toEqual({});
  });
  it('un valore guasto nel dispositivo non rompe nulla', () => {
    const st = store();
    st.d[CONFIG_KEY] = '{non json';
    expect(readStoredConfig(st)).toEqual({});
    st.d[CONFIG_KEY] = JSON.stringify({ anonKey: 'sb_secret_AbCdEfGhIjKlMnOpQrStUv' });
    expect(readStoredConfig(st)).toEqual({});
  });
});
