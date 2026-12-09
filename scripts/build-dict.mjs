// Genera src/dict/cedict.tsv da CC-CEDICT (pacchetto npm cedict-json, dump del 2025-12-13).
// Formato compatto, una voce per riga: semplificato \t pinyin numerico \t significato \t significato …
// Voci con stessa parola e stessa lettura (varianti tradizionali) vengono unite.
// Il file derivato resta sotto CC BY-SA 4.0 (vedi src/dict/LICENSE.md).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const entries = JSON.parse(readFileSync('node_modules/cedict-json/cedict.json', 'utf8'));
const merged = new Map();
for (const e of entries) {
  const pinyin = e.pinyin.trim().replace(/u:/g, 'v').toLowerCase();
  const key = `${e.simplified}\t${pinyin}`;
  const defs = e.english.map((d) => d.replace(/[\t\r\n]+/g, ' ').trim()).filter(Boolean);
  if (!merged.has(key)) merged.set(key, []);
  for (const d of defs) if (!merged.get(key).includes(d)) merged.get(key).push(d);
}
const lines = [...merged].map(([k, defs]) => `${k}\t${defs.join('\t')}`);
mkdirSync('src/dict', { recursive: true });
writeFileSync('src/dict/cedict.tsv', lines.join('\n') + '\n');
console.log(`cedict.tsv: ${lines.length} voci da ${entries.length} righe CC-CEDICT`);
