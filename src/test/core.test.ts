// Logica pura: trascrizioni, link, dettato, risposte dell'AI, livello, consigli, grammatica, impostazioni.
import { describe, expect, it } from 'vitest';
import { consiglia, valuta } from '../core/consigli';
import type { Contesto } from '../core/consigli';
import { confronta } from '../core/dettato';
import { strutture } from '../core/grammatica';
import { riconosci } from '../core/indirizzi';
import { copertura, livelloTesto } from '../core/livello';
import { leggiRispostaAi, messaggioPerAi } from '../core/perAi';
import { toMarks, toNumeric } from '../core/pinyin';
import { leggiTrascrizione, rigaA } from '../core/sottotitoli';
import { contenutoVideo, leggiFeed } from '../dati/catalogo';
import { PREDEFINITE, pulisci } from '../dati/impostazioni';

const p = (t: string) => t.split(' ').map((x) => ({ t: x, p: /[㐀-鿿]/.test(x) ? ['a'] : [] }));

describe('trascrizioni', () => {
  it('copiata da YouTube, con i tempi su righe proprie e la durata a parole', () => {
    const r = leggiTrascrizione('0:03\n3 secondi\n大家好\n0:06\n今天做火锅\n1:02:10\n再见');
    expect(r.map((x) => [x.testo, x.da])).toEqual([
      ['大家好', 3000],
      ['今天做火锅', 6000],
      ['再见', 3730000],
    ]);
    expect(r[0].a).toBe(6000);
  });
  it('SRT con doppia lingua: la riga cinese è il testo, l’altra la traduzione', () => {
    expect(leggiTrascrizione('1\n00:00:01,000 --> 00:00:02,500\n你好\nCiao\n')).toEqual([
      { testo: '你好', da: 1000, a: 2500, it: 'Ciao' },
    ]);
  });
  it('LRC e testo semplice', () => {
    expect(leggiTrascrizione('[ti:x]\n[00:10.50]故事的小黄花\n[00:14.00]')[0]).toMatchObject({
      testo: '故事的小黄花',
      da: 10500,
      a: 14000,
    });
    expect(leggiTrascrizione('你好。你去哪儿？我回家！').map((x) => x.testo)).toEqual([
      '你好。',
      '你去哪儿？',
      '我回家！',
    ]);
    expect(leggiTrascrizione('  ')).toEqual([]);
  });
  it('riga attiva', () => {
    const r = [{ da: 1000 }, { da: 3000 }];
    expect([0, 1000, 2999, 9000].map((ms) => rigaA(r, ms))).toEqual([-1, 0, 0, 1]);
  });
});
it('link condivisi', () => {
  expect(riconosci('Guarda qui https://youtu.be/abcdefghijk?t=1m5s')).toEqual({
    tipo: 'youtube',
    id: 'abcdefghijk',
    ms: 65000,
  });
  expect(riconosci('https://www.bilibili.com/video/BV1xx411c7mD/')).toEqual({
    tipo: 'bilibili',
    id: 'BV1xx411c7mD',
  });
  expect(riconosci('https://example.com/a.mp3')?.tipo).toBe('audio');
  expect(riconosci('javascript:alert(1)')).toBeNull();
});
it('dettato', () => {
  expect(confronta('我去商店。', '我去商店').percento).toBe(100);
  const r = confronta('我去商店', '我去上店');
  expect(r.percento).toBe(75);
  expect(
    r.segni
      .filter((s) => s.esito !== 'giusto')
      .map((s) => s.c)
      .sort(),
  ).toEqual(['上', '商'].sort());
});
it('messaggio e risposta dell’AI', () => {
  expect(messaggioPerAi('x', ['你好'], 60)).toContain('61. 你好');
  const r = leggiRispostaAi('Ecco:\n1. Ciao\n**2.** Come va?\n9. fuori', 3);
  expect([...r.traduzioni]).toEqual([
    [0, 'Ciao'],
    [1, 'Come va?'],
  ]);
  expect(r.mancanti).toEqual([3]);
  expect(leggiRispostaAi('non saprei', 2).errore).toBeTruthy();
});
it('pinyin con segni e numeri', () => {
  expect(['lü4', 'nv3', 'huo3', 'gui4', 'liu2', 'ma5'].map(toMarks)).toEqual([
    'lǜ',
    'nǚ',
    'huǒ',
    'guì',
    'liú',
    'ma',
  ]);
  expect(toNumeric('guō')).toBe('guo1');
});
it('livello e parole conosciute', () => {
  const hsk = new Map([
    ['我', 1],
    ['喝', 1],
    ['茶', 1],
    ['经济', 5],
  ]);
  expect(livelloTesto(p('我 喝 茶'), hsk)).toBe(1);
  expect(livelloTesto(p('我 喝 经济'), hsk)).toBe(5);
  const c = copertura(p('我 喝 经济'), (w) => (w === '经济' ? 'studio' : 'nuova'), hsk, 1);
  expect(c).toMatchObject({ totale: 3, note: 1, percento: 33 });
});
it('grammatica: solo strutture presenti, con gli identificativi di Studio', () => {
  const r = strutture([{ t: p('因为 下雨 ， 所以 我 没 去') }, { t: p('他 把 书 给 我 了 。') }]);
  expect(r.map((x) => x.id)).toEqual(['yinwei-suoyi', 'ba', 'le']);
  expect(r[1].riga).toBe(1);
  expect(strutture([{ t: p('你好') }])).toEqual([]);
});
describe('consigli', () => {
  const x: Contesto = {
    livello: 3,
    interessi: ['cucina'],
    hsk: new Map(),
    progressi: new Map(),
    adesso: Date.parse('2026-12-22T10:00:00Z'),
    stati: new Map([
      [
        '火锅',
        {
          zh: '火锅',
          lemmaId: '1',
          stato: 'studio' as const,
          pinyin: '',
          significato: '',
          hsk: 7,
          scadenza: null,
          debole: true,
        },
      ],
    ]),
  };
  const c = (id: string, titolo: string, tema = 'vita') => ({
    ...contenutoVideo(id, ''),
    id,
    fonteId: id,
    tema,
    titolo: p(titolo),
    quando: '2026-12-10T00:00:00Z',
  });
  it('prima le parole difficili, con il motivo scritto', () => {
    const r = consiglia([c('a', '今天 天气'), c('b', '做 火锅')], x, 2);
    expect(r[0].c.id).toBe('b');
    expect(r[0].motivi[0]).toContain('火锅');
  });
  it('un contenuto già finito scende', () => {
    const f = {
      ...x,
      progressi: new Map([
        [
          'b',
          {
            id: 'b',
            ms: 0,
            riga: 0,
            minuti: 1,
            volte: 1,
            finito: true,
            aperto: '',
            aggiornato: '',
          },
        ],
      ]),
    };
    expect(valuta(c('b', '做 火锅'), f).punti).toBeLessThan(
      valuta(c('b', '做 火锅'), x).punti - 10,
    );
  });
});
it('impostazioni: valori fuori misura o sconosciuti non rompono l’app', () => {
  const r = pulisci({
    corpo: 900,
    colore: 'lime',
    barra: ['cerca'],
    home: ['apertura', 'boh'],
    tutorial: 7,
  });
  expect(r).toMatchObject({ corpo: 42, colore: 'giada', home: ['apertura'], tutorial: 'da-fare' });
  expect(r.barra).toContain('io');
  expect(r.barra.length).toBeGreaterThanOrEqual(3);
  expect(pulisci(null)).toEqual(PREDEFINITE);
});
it('feed RSS e Atom', () => {
  const r = leggiFeed(
    '<rss><channel><title>Prova</title><item><title>新闻</title><link>https://example.com/1</link><description>&lt;p&gt;你好&lt;/p&gt;</description></item></channel></rss>',
  );
  expect(r?.nome).toBe('Prova');
  expect(r?.voci[0]).toMatchObject({ titolo: '新闻', url: 'https://example.com/1' });
  expect(leggiFeed('<html></html>')).toBeNull();
});
