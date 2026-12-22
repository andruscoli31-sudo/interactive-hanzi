// «Importa dal vecchio account»: legge (mai scrive) i dati della versione 1 dal suo vecchio progetto Supabase.
import { leggiV1 } from '../dati/migrazioneV1';
import { applicaV1 } from '../dati/azioni';

const URL_V1 = 'https://efbbdrjjtebllokjvvxb.supabase.co';
const TAVOLE = [
  'contents',
  'lexical_items',
  'occurrences',
  'saves',
  'drafts',
  'collections',
  'collection_contents',
];

export function chiaveVecchia(): string {
  try {
    return (
      (JSON.parse(localStorage.getItem('ih.config') ?? '{}') as { anonKey?: string }).anonKey ?? ''
    );
  } catch {
    return '';
  }
}
const segreta = (k: string): boolean => {
  if (/^sb_secret_/i.test(k)) return true;
  try {
    return (
      (JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string })
        .role === 'service_role'
    );
  } catch {
    return false;
  }
};
export async function importaVecchio(
  email: string,
  password: string,
  chiave: string,
): Promise<number> {
  const k = chiave.trim();
  if (segreta(k))
    throw new Error(
      'Questa è una chiave segreta: non va mai usata in un’app. Serve quella pubblica.',
    );
  const acc = await fetch(`${URL_V1}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: k, 'content-type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  if (!acc.ok)
    throw new Error(
      acc.status === 401
        ? 'La chiave pubblica del vecchio progetto non è valida.'
        : 'Email o password non corretti.',
    );
  const { access_token } = (await acc.json()) as { access_token: string };
  const library: Record<string, Record<string, unknown>[]> = {};
  for (const t of TAVOLE) {
    library[t] = [];
    for (let da = 0; ; da += 1000) {
      const r = await fetch(`${URL_V1}/rest/v1/${t}?select=*&limit=1000&offset=${da}`, {
        headers: { apikey: k, authorization: `Bearer ${access_token}` },
      });
      if (r.status === 404) break;
      if (!r.ok) throw new Error('Il vecchio progetto non ha risposto: riprova.');
      const righe = (await r.json()) as Record<string, unknown>[];
      library[t].push(...righe);
      if (righe.length < 1000) break;
    }
  }
  // Nel vecchio database la chiave della fonte stava dentro «metadata».
  for (const c of library.contents)
    c.source_key ??= (c.metadata as { source_key?: string } | null)?.source_key;
  return applicaV1(leggiV1({ library }));
}
