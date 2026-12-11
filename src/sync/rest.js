// `remote` per il motore di sincronizzazione, sopra PostgREST (Supabase). La sicurezza sta nella RLS: servono la chiave
// PUBBLICA (apikey) e il token dell'utente; ogni richiesta vale solo per le sue righe. Test con fetch simulato: tests/sync.rest.test.js.
const PAGE = 1000;

export function createRestRemote({ baseUrl, anonKey, getToken, fetchFn }) {
  const base = String(baseUrl ?? '').replace(/\/+$/, '');
  const headers = async (extra = {}) => ({
    apikey: anonKey,
    Authorization: `Bearer ${await getToken()}`,
    'Content-Type': 'application/json',
    ...extra,
  });
  const check = async (res, what) => {
    if (res.ok) return res;
    let detail = '';
    try {
      const j = await res.json();
      detail = j.message ?? j.hint ?? '';
      // PGRST205 / 404 «schema cache»: le tabelle di Interactive Hanzi non esistono ancora nel database.
      if (j.code === 'PGRST205' || (res.status === 404 && /schema cache/i.test(detail)))
        throw Object.assign(
          new Error(
            'Il database non ha ancora le tabelle di Interactive Hanzi: vanno applicate le migrazioni (docs/supabase-setup.md, passo «migrazioni»). I tuoi dati restano su questo dispositivo.',
          ),
          { tablesMissing: true },
        );
    } catch (e) {
      if (e.tablesMissing) throw e;
      /* corpo non JSON */
    }
    throw new Error(`${what} non riuscito (${res.status})${detail ? `: ${detail}` : ''}`);
  };
  return {
    /** Tutte le righe (modificate dopo `sinceMs`, se dato), a pagine. */
    async select(table, sinceMs = null) {
      const out = [];
      for (let offset = 0; ; offset += PAGE) {
        const filter =
          sinceMs == null
            ? ''
            : `&updated_at=gt.${encodeURIComponent(new Date(sinceMs).toISOString())}`;
        const order = ['collection_contents', 'collection_lexical_items'].includes(table)
          ? ''
          : '&order=updated_at.asc';
        const url = `${base}/rest/v1/${table}?select=*${filter}${order}&limit=${PAGE}&offset=${offset}`;
        const res = await check(
          await fetchFn(url, { headers: await headers() }),
          `Lettura di ${table}`,
        );
        const rows = await res.json();
        out.push(...rows);
        if (rows.length < PAGE) return out;
      }
    },
    async upsert(table, rows, onConflict) {
      if (!rows.length) return;
      // PostgREST vuole le stesse chiavi in ogni riga di una richiesta (PGRST102 «All object keys must match»):
      // si raggruppa per insieme di campi, senza riempire con null (non si azzera mai ciò che c'è già nel database).
      const groups = new Map();
      for (const r of rows) {
        const sig = Object.keys(r).sort().join(',');
        if (!groups.has(sig)) groups.set(sig, []);
        groups.get(sig).push(r);
      }
      for (const group of groups.values()) {
        const res = await fetchFn(`${base}/rest/v1/${table}?on_conflict=${onConflict}`, {
          method: 'POST',
          headers: await headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify(group),
        });
        await check(res, `Invio a ${table}`);
      }
    },
    async remove(table, match) {
      const q = Object.entries(match)
        .map(([k, v]) => `${k}=eq.${encodeURIComponent(v)}`)
        .join('&');
      await check(
        await fetchFn(`${base}/rest/v1/${table}?${q}`, {
          method: 'DELETE',
          headers: await headers(),
        }),
        `Rimozione da ${table}`,
      );
    },
  };
}
