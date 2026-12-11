// Chiave pubblica del progetto inserita dall'utente nell'app (Impostazioni › Account): resta nel dispositivo.
// Accetta SOLO chiavi pubbliche (anon/publishable): le chiavi «secret» e «service_role» sono rifiutate. Test: tests/config-store.test.js.
export const CONFIG_KEY = 'ih.config';

/** @returns {{ok:true,key:string}|{ok:false,error:string}} */
export function validatePublicKey(raw) {
  const key = String(raw ?? '').trim();
  if (!key) return { ok: false, error: 'Incolla la chiave pubblica del progetto.' };
  if (/^sb_secret_/i.test(key))
    return {
      ok: false,
      error:
        'Questa è una chiave SEGRETA: non va mai usata nell’app. Serve la chiave pubblica (anon o publishable).',
    };
  if (!/^[A-Za-z0-9._-]{20,}$/.test(key))
    return {
      ok: false,
      error: 'La chiave non sembra valida (caratteri non ammessi o troppo corta).',
    };
  if (key.split('.').length === 3) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role && payload.role !== 'anon')
        return {
          ok: false,
          error: `Questa chiave ha il ruolo «${payload.role}»: non va mai usata nell’app. Serve la chiave pubblica «anon».`,
        };
    } catch {
      return { ok: false, error: 'La chiave non sembra valida.' };
    }
  }
  return { ok: true, key };
}

export function readStoredConfig(storage) {
  try {
    const c = JSON.parse(storage?.getItem(CONFIG_KEY) ?? 'null');
    const v = validatePublicKey(c?.anonKey);
    return v.ok ? { anonKey: v.key } : {};
  } catch {
    return {};
  }
}

export function saveStoredConfig(storage, raw) {
  if (raw === '' || raw == null) {
    storage.removeItem(CONFIG_KEY);
    return { ok: true, key: '' };
  }
  const v = validatePublicKey(raw);
  if (v.ok) storage.setItem(CONFIG_KEY, JSON.stringify({ anonKey: v.key }));
  return v;
}

/** Intestazioni per le funzioni Edge: `apikey` sempre; `Authorization: Bearer` solo se la chiave è un JWT
 *  (la chiave anon classica). Una chiave publishable `sb_publishable_…` come Bearer viene scambiata per un JWT non valido. */
export function functionHeaders(key) {
  if (!key) return {};
  return String(key).split('.').length === 3
    ? { apikey: key, authorization: `Bearer ${key}` }
    : { apikey: key };
}
