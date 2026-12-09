// Copia delle impostazioni nel database (tabella user_settings, una riga per utente, protetta da RLS).
// Serve un accesso (sessione) dell'utente: senza sessione l'app lavora solo sul dispositivo e lo dichiara.
// Regola dei conflitti: l'ultima modifica vince (updated_at). Test con fetch simulato: tests/settings-remote.test.js.
import { normalizeSettings, SCHEMA_VERSION } from './settings.js';

/**
 * @param opts { config:{supabaseUrl, anonKey}, getSession: () => ({accessToken, userId}) | null, fetchFn }
 */
export function createRemoteSettings({ config, getSession = () => null, fetchFn }) {
  const base = String(config?.supabaseUrl ?? '').replace(/\/+$/, '');
  const session = () => getSession?.() ?? null;
  const headers = (s) => ({
    apikey: config.anonKey,
    Authorization: `Bearer ${s.accessToken}`,
    'Content-Type': 'application/json',
  });
  const available = () =>
    Boolean(base && config?.anonKey && session()?.accessToken && session()?.userId);

  return {
    available,
    /** Perché non è disponibile (messaggio per l'interfaccia). */
    reason() {
      if (!base || !config?.anonKey)
        return 'Database non configurato: le impostazioni restano su questo dispositivo.';
      if (!session()?.accessToken)
        return 'Accesso all’account non attivo: le impostazioni restano su questo dispositivo.';
      return '';
    },
    /** @returns {Promise<{settings, updatedAt}|null>} */
    async pull() {
      const s = session();
      if (!available()) return null;
      const res = await fetchFn(
        `${base}/rest/v1/user_settings?select=settings,updated_at&user_id=eq.${encodeURIComponent(s.userId)}&limit=1`,
        { headers: headers(s) },
      );
      if (!res.ok) throw new Error(`Lettura delle impostazioni non riuscita (${res.status}).`);
      const rows = await res.json();
      if (!rows?.length) return null;
      return {
        settings: normalizeSettings(rows[0].settings),
        updatedAt: Date.parse(rows[0].updated_at) || 0,
      };
    },
    async push(settings) {
      const s = session();
      if (!available()) return false;
      const res = await fetchFn(`${base}/rest/v1/user_settings?on_conflict=user_id`, {
        method: 'POST',
        headers: { ...headers(s), Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          user_id: s.userId,
          settings,
          schema_version: SCHEMA_VERSION,
        }),
      });
      if (!res.ok) throw new Error(`Salvataggio delle impostazioni non riuscito (${res.status}).`);
      return true;
    },
  };
}

/**
 * Sincronizzazione: confronta la modifica locale con quella remota; vince la più recente.
 * @returns {'pulled'|'pushed'|'same'|'offline'}
 */
export async function syncSettings(local, remote) {
  if (!remote.available()) return 'offline';
  const r = await remote.pull();
  if (!r) {
    await remote.push(local.get());
    return 'pushed';
  }
  if (r.updatedAt > local.updatedAt) {
    local.replace(r.settings, r.updatedAt);
    return 'pulled';
  }
  if (r.updatedAt < local.updatedAt) {
    await remote.push(local.get());
    return 'pushed';
  }
  return 'same';
}
