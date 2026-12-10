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
  let recovering = false;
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
    /**
     * Chiede a Supabase il link per reimpostare la password. Risponde allo stesso modo anche se l'email
     * non esiste (non rivela quali indirizzi sono registrati).
     */
    async requestReset(email, redirectTo) {
      if (!email) throw new Error('Inserisci la tua email.');
      if (!base || !config?.anonKey) throw new Error('Database non configurato.');
      const q = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
      const res = await fetchFn(`${base}/auth/v1/recover${q}`, {
        method: 'POST',
        headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) throw new Error(`Invio del link non riuscito (${res.status}).`);
      return true;
    },
    /**
     * Cambia la password dell'account connesso. Con la sessione di recupero (dal link della posta)
     * basta la stessa chiamata: il token è già in sessione.
     */
    async updatePassword(newPassword) {
      if (!newPassword || newPassword.length < 8)
        throw new Error('La password deve avere almeno 8 caratteri.');
      const token = await this.getToken();
      const res = await fetchFn(`${base}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: newPassword }),
      });
      if (!res.ok) throw new Error(`Cambio password non riuscito (${res.status}).`);
      recovering = false;
      return true;
    },
    /** True se l'app è stata aperta dal link di recupero e la nuova password non è ancora impostata. */
    isRecovering: () => recovering,
    /**
     * Se l'app è stata aperta dal link di recupero (fragment con type=recovery), salva la sessione
     * e restituisce true: l'interfaccia deve chiedere la nuova password. Altrimenti non fa nulla.
     */
    async acceptRecoveryHash(hash) {
      const p = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
      if (p.get('type') !== 'recovery' || !p.get('access_token')) return false;
      const accessToken = p.get('access_token');
      // Il fragment non contiene l'id utente: lo chiediamo al server con il token ricevuto.
      const res = await fetchFn(`${base}/auth/v1/user`, {
        headers: { apikey: config.anonKey, Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Link di recupero scaduto o non valido: richiedine uno nuovo.');
      const u = await res.json();
      const expires = Number(p.get('expires_in')) || 3600;
      save({
        accessToken,
        refreshToken: p.get('refresh_token') ?? '',
        userId: u.id,
        email: u.email ?? '',
        expiresAt: now() + expires * 1000,
      });
      recovering = true;
      return true;
    },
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
