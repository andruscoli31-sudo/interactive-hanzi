import { describe, it, expect } from 'vitest';
import { createAuth, SESSION_KEY } from '../src/auth/session.js';

const store = () => {
  const d = {};
  return {
    d,
    getItem: (k) => d[k] ?? null,
    setItem: (k, v) => (d[k] = v),
    removeItem: (k) => delete d[k],
  };
};
const cfg = { supabaseUrl: 'https://p.supabase.co/', anonKey: 'pub' };
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const tok = (over = {}) => ({
  access_token: 'AT',
  refresh_token: 'RT',
  expires_in: 3600,
  user: { id: 'u1', email: 'x@y.z' },
  ...over,
});

describe('accesso', () => {
  it('entra con email e password e usa solo la chiave pubblica', async () => {
    const calls = [];
    const st = store();
    const a = createAuth({
      storage: st,
      config: cfg,
      fetchFn: async (u, o) => (calls.push([u, o]), reply(200, tok())),
      now: () => 1000,
    });
    await a.signIn('x@y.z', 'pw');
    expect(calls[0][0]).toBe('https://p.supabase.co/auth/v1/token?grant_type=password');
    expect(calls[0][1].headers.apikey).toBe('pub');
    expect(a.getSession()).toMatchObject({ accessToken: 'AT', userId: 'u1', email: 'x@y.z' });
    const saved = st.d[SESSION_KEY];
    expect(saved).not.toMatch(/pw/); // la password non si salva
    expect(createAuth({ storage: st, config: cfg, fetchFn: null }).getSession().userId).toBe('u1');
  });
  it('credenziali errate: messaggio chiaro, nessuna sessione', async () => {
    const a = createAuth({ storage: store(), config: cfg, fetchFn: async () => reply(400, {}) });
    await expect(a.signIn('a@b.c', 'x')).rejects.toThrow('Email o password non corrette.');
    expect(a.getSession()).toBeNull();
    await expect(a.signIn('', '')).rejects.toThrow('Inserisci email e password.');
  });
  it('rinnovo: token valido non tocca la rete; scaduto sì', async () => {
    let t = 0;
    let n = 0;
    const a = createAuth({
      storage: store(),
      config: cfg,
      now: () => t,
      fetchFn: async () => (n++, reply(200, tok({ access_token: `AT${n}` }))),
    });
    await a.signIn('a@b.c', 'x');
    expect(await a.getToken()).toBe('AT1');
    expect(n).toBe(1);
    t = 3_600_000;
    expect(await a.getToken()).toBe('AT2');
    expect(a.getSession().userId).toBe('u1');
  });
  it('rinnovo rifiutato: si esce', async () => {
    let t = 0;
    let first = true;
    const a = createAuth({
      storage: store(),
      config: cfg,
      now: () => t,
      fetchFn: async () => {
        if (first) {
          first = false;
          return reply(200, tok());
        }
        return reply(400, {});
      },
    });
    await a.signIn('a@b.c', 'x');
    t = 9_999_999;
    await expect(a.getToken()).rejects.toThrow('Sessione scaduta');
    expect(a.getSession()).toBeNull();
  });
  it('senza chiave pubblica non è disponibile', async () => {
    const a = createAuth({
      storage: store(),
      config: { supabaseUrl: 'https://p', anonKey: '' },
      fetchFn: null,
    });
    expect(a.available()).toBe(false);
    await expect(a.signIn('a@b.c', 'x')).rejects.toThrow('Database non configurato.');
  });
});

describe('reset della password', () => {
  it('richiesta del link: usa la chiave pubblica e rimanda alla pagina dell’app', async () => {
    const calls = [];
    const a = createAuth({
      storage: store(),
      config: cfg,
      fetchFn: async (u, o) => (calls.push([u, o]), reply(200, {})),
    });
    await a.requestReset('x@y.z', 'https://app.example/hanzi/');
    expect(calls[0][0]).toBe(
      'https://p.supabase.co/auth/v1/recover?redirect_to=https%3A%2F%2Fapp.example%2Fhanzi%2F',
    );
    expect(calls[0][1].headers.apikey).toBe('pub');
    expect(JSON.parse(calls[0][1].body)).toEqual({ email: 'x@y.z' });
  });
  it('richiesta del link: errore del server → messaggio, nessun dato salvato', async () => {
    const a = createAuth({ storage: store(), config: cfg, fetchFn: async () => reply(500, {}) });
    await expect(a.requestReset('x@y.z')).rejects.toThrow('Invio del link non riuscito (500).');
    await expect(a.requestReset('')).rejects.toThrow('Inserisci la tua email.');
  });
  it('link di recupero: salva la sessione, segna il recupero e non salva password', async () => {
    const st = store();
    const a = createAuth({
      storage: st,
      config: cfg,
      now: () => 1000,
      fetchFn: async () => reply(200, { id: 'u1', email: 'x@y.z' }),
    });
    const hash = '#access_token=RECOVER&refresh_token=RT2&expires_in=3600&type=recovery';
    expect(await a.acceptRecoveryHash(hash)).toBe(true);
    expect(a.isRecovering()).toBe(true);
    expect(a.getSession()).toMatchObject({ accessToken: 'RECOVER', userId: 'u1', email: 'x@y.z' });
    expect(st.d[SESSION_KEY]).not.toMatch(/password/);
  });
  it('un fragment senza recupero non cambia nulla', async () => {
    const a = createAuth({ storage: store(), config: cfg, fetchFn: async () => reply(200, {}) });
    expect(await a.acceptRecoveryHash('#settings')).toBe(false);
    expect(a.isRecovering()).toBe(false);
  });
  it('cambio password: serve sessione, minimo 8 caratteri, poi esce dal recupero', async () => {
    const calls = [];
    let n = 0;
    const a = createAuth({
      storage: store(),
      config: cfg,
      now: () => 0,
      fetchFn: async (u, o) => {
        calls.push([u, o]);
        if (u.includes('/auth/v1/user') && !u.includes('?')) n++;
        return n ? reply(200, { id: 'u1', email: 'x@y.z' }) : reply(200, tok());
      },
    });
    await expect(a.updatePassword('abcdefgh')).rejects.toThrow('Accesso non effettuato.');
    await a.signIn('x@y.z', 'vecchia');
    await expect(a.updatePassword('corta')).rejects.toThrow('almeno 8 caratteri');
    await a.acceptRecoveryHash('#access_token=R&type=recovery');
    expect(a.isRecovering()).toBe(true);
    await a.updatePassword('nuovapassword');
    const put = calls.find((c) => c[1].method === 'PUT');
    expect(put[0]).toBe('https://p.supabase.co/auth/v1/user');
    expect(put[1].headers.Authorization).toMatch(/^Bearer /);
    expect(JSON.parse(put[1].body)).toEqual({ password: 'nuovapassword' });
    expect(a.isRecovering()).toBe(false);
  });
});
