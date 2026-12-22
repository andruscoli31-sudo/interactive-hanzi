// Prepara letture graduate, poesie, chengyu e classici (catalogo/letture/*.txt) in public/data/letture.json con parole e pinyin.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { creaAnnota } from '../src/core/annota.ts';
import { parseDizionario } from '../src/core/dizionario.ts';
import { livelloTesto } from '../src/core/livello.ts';

const jieba = createRequire(import.meta.url)('jieba-wasm');
const annota = creaAnnota(
  (t) => jieba.cut(t, true),
  parseDizionario(readFileSync('public/dict/cedict.tsv', 'utf8')),
);
const hsk = new Map(
  Object.entries(JSON.parse(readFileSync('public/dict/hsk.json', 'utf8'))).flatMap(([l, w]) =>
    w.map((x) => [x, Number(l)]),
  ),
);
const compatta = (p) => p.map((x) => (x.p.length ? `${x.t}|${x.p.join(' ')}` : x.t));
const FILE = { graduate: 'lettura', poesie: 'poesia', chengyu: 'chengyu', classici: 'classico' };
const AUTORE = {
  lettura: 'Interactive Hanzi (testo scritto con AI)',
  chengyu: 'Storia tradizionale (testo scritto con AI)',
};
const out = [];
for (const [file, tipo] of Object.entries(FILE)) {
  let c = null;
  for (const riga of readFileSync(`catalogo/letture/${file}.txt`, 'utf8').split('\n')) {
    if (!riga.trim() || riga.startsWith('#')) continue;
    if (riga.startsWith('@')) {
      const [id, livello, tema, t, it, autore] = riga.slice(1).split('|');
      c = {
        id: `l-${id}`,
        k: tipo,
        m: tema,
        d: Number(livello),
        t: compatta(annota(t)),
        it,
        a: autore ?? AUTORE[tipo],
        r: [],
      };
      out.push(c);
      continue;
    }
    const [zh, it] = riga.split(' = ');
    if (!it) throw new Error(`Riga senza traduzione: ${riga}`);
    c.r.push({ t: compatta(annota(zh)), it });
  }
}
for (const c of out) {
  const parole = c.r.flatMap((r) =>
    r.t.map((x) => {
      const [t, p] = x.split('|');
      return { t, p: p ? p.split(' ') : [] };
    }),
  );
  c.l = livelloTesto(parole, hsk);
}
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/letture.json', JSON.stringify(out));
console.log(out.length, 'testi;', out.map((c) => `${c.id}:${c.d}/${c.l}`).join(' '));
