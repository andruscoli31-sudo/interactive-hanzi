// Prova su feed REALI con lo stesso codice della funzione Supabase (nessun dato salvato, solo un riepilogo).
// Uso: node scripts/check-feeds.mjs [indirizzo …]   (senza argomenti: due feed cinesi pubblici)
import { XMLParser } from 'fast-xml-parser';
import {
  fetchLimited,
  looksLikeFeed,
  createXmlParser,
  normalizeFeed,
} from '../supabase/functions/_shared/feed-core.js';

const urls = process.argv.slice(2);
if (!urls.length) {
  urls.push('https://feeds.bbci.co.uk/zhongwen/simp/rss.xml', 'https://rss.dw.com/rdf/rss-chi-all');
}
let failed = 0;
for (const url of urls) {
  try {
    const { text, finalUrl } = await fetchLimited(url, { fetchFn: fetch });
    if (!looksLikeFeed(text)) throw new Error('la risposta non è un feed');
    const { feed, items } = normalizeFeed(createXmlParser(XMLParser).parse(text), {
      feedUrl: finalUrl,
    });
    const withDate = items.filter((i) => i.published_at).length;
    const longest = Math.max(0, ...items.map((i) => [...i.excerpt].length));
    console.log(
      `OK   ${url}\n     «${feed.title}» · ${feed.language ?? 'lingua n.d.'} · ${items.length} elementi (${withDate} con data, estratto max ${longest} caratteri)`,
    );
    console.log(`     primo: ${items[0]?.title} → ${items[0]?.url}`);
    if (!items.length) throw new Error('nessun elemento');
  } catch (e) {
    failed++;
    console.log(`FAIL ${url}\n     ${e.code ?? ''} ${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
