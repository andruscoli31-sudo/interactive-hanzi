// Accesso: lo stesso account di Hanzi Studio (stesso progetto Supabase, stessa sessione nel browser). La chiave è quella pubblica.
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { crea } from '../dati/stato';

export const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  'https://qqwxapradwugwtqttzyg.supabase.co';
const CHIAVE_PUBBLICA =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  'sb_publishable_2i5E_todayKNgwnEDL4zoQ_qVKpgW1y';
export const chiavePubblica = CHIAVE_PUBBLICA;

export const sessione = crea<Session | null | undefined>(undefined);
let cliente: Promise<SupabaseClient> | null = null;
export const supabase = (): Promise<SupabaseClient> =>
  (cliente ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(SUPABASE_URL, CHIAVE_PUBBLICA, {
      auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true },
    });
    c.auth.onAuthStateChange((_e, s) => sessione.set(s));
    return c;
  }));

interface Nativo {
  isNativePlatform?(): boolean;
  Plugins?: {
    App?: { addListener(e: 'appUrlOpen', f: (x: { url: string }) => void): void };
    Browser?: { open(o: { url: string }): Promise<void>; close(): Promise<void> };
  };
}
const capacitor = (): Nativo | undefined =>
  (globalThis as unknown as { Capacitor?: Nativo }).Capacitor;
export const nellApk = (): boolean => !!capacitor()?.isNativePlatform?.();
const RITORNO_APK = 'hanzi://accesso';
const ritorno = () => (nellApk() ? RITORNO_APK : `${location.origin}${import.meta.env.BASE_URL}`);

export async function avviaAccesso(): Promise<void> {
  // Senza una sessione salvata e senza un ritorno dal login non serve caricare la libreria di accesso.
  const salvata = Object.keys(localStorage).some((k) => /^sb-.*-auth-token/.test(k));
  if (nellApk())
    capacitor()?.Plugins?.App?.addListener('appUrlOpen', ({ url }) => void entraDaLink(url));
  if (!salvata && !location.hash.includes('access_token')) {
    sessione.set(null);
    return;
  }
  const { data } = await (await supabase()).auth.getSession();
  sessione.set(data.session);
  if (location.hash.includes('access_token'))
    history.replaceState(history.state, '', location.pathname + location.search);
}
async function entraDaLink(url: string) {
  if (!url.startsWith(RITORNO_APK)) return;
  const p = new URLSearchParams(url.split('#')[1] ?? '');
  const access_token = p.get('access_token');
  const refresh_token = p.get('refresh_token');
  if (access_token && refresh_token)
    await (await supabase()).auth.setSession({ access_token, refresh_token });
  await capacitor()
    ?.Plugins?.Browser?.close()
    .catch(() => undefined);
}
export async function entraConGoogle(): Promise<void> {
  const { data, error } = await (
    await supabase()
  ).auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: ritorno(), skipBrowserRedirect: nellApk() },
  });
  if (error) throw error;
  if (nellApk() && data.url) await capacitor()?.Plugins?.Browser?.open({ url: data.url });
}
export async function entraConEmail(email: string): Promise<void> {
  const { error } = await (
    await supabase()
  ).auth.signInWithOtp({ email, options: { emailRedirectTo: ritorno() } });
  if (error) throw error;
}
export async function esci(): Promise<void> {
  // Solo questo dispositivo: gli altri restano collegati.
  await (await supabase()).auth.signOut({ scope: 'local' });
}
