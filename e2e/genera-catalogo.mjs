// Scrive e2e/catalogo-finto.json: contenuti inventati, per non dipendere dalla rete e non copiare titoli veri.
import { writeFileSync } from 'node:fs';

const v = (id, tipo, titolo, l, x = {}) => ({
  id,
  f: `f-${tipo}`,
  t: titolo.split(' '),
  u: `https://example.com/${id}`,
  q: '2026-12-20T08:00:00.000Z',
  l,
  ...x,
});
const yt = (n) => ({ v: `prova00000${n}`, u: `https://www.youtube.com/watch?v=prova00000${n}` });
const fonte = (tipo, tema) => ({
  id: `f-${tipo}`,
  nome: `Fonte ${tipo}`,
  tipo,
  tema,
  feed: `https://example.com/${tipo}.xml`,
  sito: 'https://example.com/',
  editore: 'Editore di prova',
  paese: 'CN',
  livello: 'A2',
  studenti: tipo !== 'notizie',
});
const voci = [
  v('v-prova000001', 'video', '在家|zài_jiā 做|zuò 火锅|huǒ_guō', 2, { ...yt(1), s: 90 }),
  v('v-prova000002', 'video', '坐|zuò 火车|huǒ_chē 去|qù 北京|běi_jīng', 1, yt(2)),
  v('v-prova000003', 'musica', '下雨|xià_yǔ 的|de 晚上|wǎn_shang', 3, yt(3)),
  v('p-prova1', 'podcast', '早上|zǎo_shang 喝|hē 什么|shén_me 茶|chá', 1, {
    a: 'https://example.com/puntata.mp3',
    s: 300,
  }),
  v('n-prova1', 'notizie', '今年|jīn_nián 的|de 雪|xuě 很|hěn 大|dà', 2, {
    e: '昨天|zuó_tiān 晚上|wǎn_shang 北京|běi_jīng 下|xià 了|le 大|dà 雪|xuě 。'.split(' '),
  }),
  v('b-prova1', 'blog', '茶馆|chá_guǎn 里|lǐ 的|de 故事|gù_shi', 4),
];
const testo = JSON.stringify(
  {
    versione: 1,
    aggiornato: '2026-12-20T09:00:00.000Z',
    fonti: [
      fonte('video', 'cucina'),
      fonte('musica', 'musica'),
      fonte('podcast', 'vita'),
      fonte('notizie', 'notizie'),
      fonte('blog', 'cultura'),
    ],
    voci,
  },
  null,
  1,
);
writeFileSync(new URL('./catalogo-finto.json', import.meta.url), testo.replace(/_/g, ' '));
