// Lavoro pesante fuori dallo schermo: jieba, CC-CEDICT, pinyin e ricerca nel dizionario.
import init, { cut } from 'jieba-wasm/web';
import wasm from '../../node_modules/jieba-wasm/pkg/web/jieba_rs_wasm_bg.wasm?url';
import { creaAnnota, taglioIntl } from '../core/annota.ts';
import type { Annota } from '../core/annota.ts';
import { parseDizionario } from '../core/dizionario.ts';
import type { Dizionario } from '../core/dizionario.ts';

const base = import.meta.env.BASE_URL;
let dizionario: Promise<Dizionario> | null = null;
let annota: Promise<Annota> | null = null;
const ilDizionario = () =>
  (dizionario ??= fetch(`${base}dict/cedict.tsv`)
    .then((r) => {
      if (!r.ok) throw new Error('Dizionario non disponibile');
      return r.text();
    })
    .then(parseDizionario)
    .catch((e) => {
      dizionario = null;
      throw e;
    }));
const lAnnota = () =>
  (annota ??= (async () => {
    const d = await ilDizionario().catch(() => null);
    const jieba = await init({ module_or_path: wasm }).then(
      () => true,
      () => false,
    );
    if (!d) annota = null;
    return creaAnnota(jieba ? (t) => cut(t, true) : taglioIntl, d);
  })());

export type Domanda =
  | { cosa: 'annota'; testi: string[] }
  | { cosa: 'voci'; parola: string }
  | { cosa: 'cerca'; testo: string };

self.onmessage = async (e: MessageEvent<{ n: number; d: Domanda }>) => {
  const { n, d } = e.data;
  try {
    let r: unknown;
    if (d.cosa === 'annota') {
      const f = await lAnnota();
      r = d.testi.map(f);
    } else {
      const z = await ilDizionario();
      r = d.cosa === 'voci' ? vociDi(z, d.parola) : z.search(d.testo);
    }
    self.postMessage({ n, r });
  } catch (err) {
    self.postMessage({ n, errore: String((err as Error).message ?? err) });
  }
};
function vociDi(z: Dizionario, parola: string) {
  const intera = z.get(parola);
  const caratteri =
    [...parola].length > 1 ? [...new Set(parola)].map((c) => ({ c, voci: z.get(c) })) : [];
  return { intera, caratteri };
}
