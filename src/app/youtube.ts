// Ricerca su YouTube con la funzione Edge del progetto comune. Se non è ancora pubblicata, l'app lo capisce e propone le alternative.
import { chiavePubblica, SUPABASE_URL } from './accesso';
import { completa, contenutoVideo } from '../dati/catalogo';
import type { Contenuto } from '../dati/tipi';

export class RicercaSpenta extends Error {}
interface Trovato {
  id: string;
  title: string;
  channel: string;
  published_at?: string;
  duration_sec?: number | null;
}
export async function cercaYoutube(q: string): Promise<Contenuto[]> {
  const chiave = `ih2.yt.${q}`;
  const gia = sessionStorage.getItem(chiave);
  let voci: Trovato[];
  if (gia) voci = JSON.parse(gia) as Trovato[];
  else {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/youtube?${new URLSearchParams({ q })}`, {
      headers: { apikey: chiavePubblica },
    }).catch(() => null);
    if (!r) throw new RicercaSpenta('Non raggiungo il servizio di ricerca.');
    const b = (await r.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      results?: Trovato[];
      message?: string;
    } | null;
    if (r.status === 404 || b?.error === 'not_configured')
      throw new RicercaSpenta('La ricerca su YouTube non è ancora attiva.');
    if (!b?.ok || !b.results)
      throw new Error(b?.message ?? 'YouTube non ha risposto: riprova tra poco.');
    voci = b.results;
    sessionStorage.setItem(chiave, JSON.stringify(voci));
  }
  return Promise.all(
    voci.map((v) =>
      completa({
        ...contenutoVideo(v.id, v.title, v.channel),
        durata: v.duration_sec ?? null,
        quando: v.published_at ?? new Date().toISOString(),
      }),
    ),
  );
}
