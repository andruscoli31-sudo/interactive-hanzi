// Accesso all'account (Supabase Auth, email + password) via REST. La sessione sta solo sul dispositivo (ih.session).
// Serve la chiave PUBBLICA (apikey); la password non viene mai salvata, solo i token. Test: tests/auth.test.js.
export const SESSION_KEY = 'ih.session';
const SKEW_MS = 60_000;

export function createAuth({ storage, config, fetchFn, now = () => Date.now() }) {
  const base = String(config?.supabaseUrl ?? '').replace(/\/+$/, '');
  const listeners = new Set();
  const load = () => {
    try {
      const s = JSON.parse(storage.getItem(SESSION_KEY) ?? 'null');
      return s?.accessToken && s?.userId ? s : null;
    } catch {
      return null;
    }
  };
  let current = load();
  const save = (s) => {
    current = s;
    try {
      if (s) storage.setItem(SESSION_KEY, JSON.stringify(s));
      else storage.removeItem?.(SESSION_KEY);
    } catch {
      /* spazio esaurito: la sessione vale finché la pagina è aperta */
    }
    listeners.forEach((fn) => fn(current));
  };
  const toSession = (j) => ({
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    userId: j.user?.id ?? current?.userId,
    email: j.user?.email ?? current?.email ?? '',
    expiresAt: j.expires_at ? j.expires_at * 1000 : now() + (j.expires_in ?? 3600) * 1000,
  });
  const call = async (grant, body, what) => {
    if (!base || !config?.anonKey) throw new Error('Database non configurato.');
    const res = await fetchFn(`${base}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST',
      headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) {
      const bad = res.status === 400 || res.status === 401;
      throw new Error(
        bad && grant === 'password'
          ? 'Email o password non corrette.'
          : `${what} non riuscito (${res.status}).`,
      );
    }
    return toSession(j);
  };
  return {
    available: () => Boolean(base && config?.anonKey),
    /** Sessione attuale (senza rete), o null. */
    getSession: () => current,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async signIn(email, password) {
      if (!email || !password) throw new Error('Inserisci email e password.');
      save(await call('password', { email, password }, 'Accesso'));
      return current;
    },
    signOut: () => save(null),
    /** Token valido: lo rinnova se sta per scadere. Se il rinnovo fallisce con risposta negativa, esce. */
    async getToken() {
      if (!current) throw new Error('Accesso non effettuato.');
      if (current.expiresAt - SKEW_MS > now()) return current.accessToken;
      try {
        save(await call('refresh_token', { refresh_token: current.refreshToken }, 'Rinnovo'));
      } catch (e) {
        if (/\((400|401)\)/.test(e.message)) save(null);
        throw new Error('Sessione scaduta: accedi di nuovo.');
      }
      return current.accessToken;
    },
  };
}
