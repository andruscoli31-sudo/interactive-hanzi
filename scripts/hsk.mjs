// Estrae dalla lista HSK 3.0 di Hanzi Studio (complete-hsk-vocabulary, MIT) l'indice livello → parole: public/dict/hsk.json.
// Uso: node scripts/hsk.mjs ../hanzi-studio/src/data/hsk30/hsk30.js
import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync(process.argv[2], 'utf8');
const testo = JSON.parse(
  src
    .slice(src.indexOf('="') + 1)
    .trim()
    .replace(/;$/, ''),
);
const out = {};
for (const riga of testo.split('\n')) {
  const [l, w] = riga.split('\t');
  if (w) (out[l] ??= []).push(w);
}
writeFileSync('public/dict/hsk.json', JSON.stringify(out));
console.log(
  Object.entries(out)
    .map(([l, w]) => `${l}: ${w.length}`)
    .join(', '),
);
