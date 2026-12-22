// Riconosce nelle righe le strutture spiegate nelle schede di grammatica di Hanzi Studio (stessi identificativi). Logica pura.
import type { Parola } from './annota.ts';

interface Regola {
  id: string;
  nome: string;
  prova: RegExp;
}
const REGOLE: Regola[] = [
  { id: 'jiran-jiu', nome: '既然…就…', prova: /既然[^。！？]*就/ },
  { id: 'suiran-danshi', nome: '虽然…但是…', prova: /虽然[^。！？]*(但|可是|不过|却)/ },
  { id: 'yinwei-suoyi', nome: '因为…所以…', prova: /因为[^。！？]*所以/ },
  { id: 'ba', nome: '把', prova: / 把 (?!手)/ },
  { id: 'bei', nome: '被', prova: / 被 / },
  { id: 'bi', nome: '比', prova: / 比 / },
  { id: 'guo', nome: '过, esperienza', prova: /(去|来|看|吃|听|见|学|做|想|说|用|读|住) ?过 / },
  {
    id: 'zai-progressivo',
    nome: '在, azione in corso',
    prova: / (正在|正) | 在 (看|听|吃|做|写|说|学习|工作|等|想|读|睡觉|哭|笑|下雨) /,
  },
  {
    id: 'classificatori',
    nome: 'Classificatori',
    prova: /[一两三四五六七八九十几这那] ?(个|本|只) /,
  },
  { id: 'le', nome: '了, azione compiuta', prova: / ?了 (?!解)/ },
  { id: 'de-attributivo', nome: '的', prova: / 的 / },
];
export interface Struttura {
  id: string;
  nome: string;
  riga: number;
}
/** Le strutture presenti, dalla più rara alla più comune, con la prima riga in cui compaiono. */
export function strutture(righe: readonly { t: readonly Parola[] }[], massimo = 4): Struttura[] {
  const testi = righe.map((r) => ` ${r.t.map((p) => p.t).join(' ')} `);
  const compatti = righe.map((r) => r.t.map((p) => p.t).join(''));
  const out: Struttura[] = [];
  for (const r of REGOLE) {
    const k = testi.findIndex((t, i) => r.prova.test(t) || r.prova.test(compatti[i]));
    if (k >= 0) out.push({ id: r.id, nome: r.nome, riga: k });
    if (out.length === massimo) break;
  }
  return out;
}
