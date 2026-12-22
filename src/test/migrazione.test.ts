// La migrazione dalla versione 1 non perde nulla: i dati di prova sono prodotti dal codice originale della versione 1.
import { describe, expect, it } from 'vitest';
import v1 from './v1.json';
import { daLocalStorage, leggiV1, quantiV1 } from '../dati/migrazioneV1';
import { leggiArrivo } from '../ponte/contratto';

const chiavi = v1.chiavi as Record<string, string>;
const daBrowser = () => leggiV1(daLocalStorage({ getItem: (k) => chiavi[k] ?? null }));

describe('migrazione dalla versione 1', () => {
  it('porta contenuti, cartelle annidate, pin, fonti, note e impostazioni', () => {
    const p = daBrowser();
    expect(p.salvati.map((s) => s.id)).toContain('v-dQw4w9WgXcQ');
    expect(p.salvati).toHaveLength(3);
    const [cucina, ravioli] = p.raccolte;
    expect([cucina.nome, ravioli.nome, ravioli.padre]).toEqual(['Cucina', 'Ravioli', cucina.id]);
    expect(p.vociRaccolte).toMatchObject([{ raccolta: ravioli.id, contenuto: 'v-dQw4w9WgXcQ' }]);
    expect(p.fonti.map((f) => f.nome)).toEqual(['BBC 中文', 'Blog mio']);
    expect(p.note[0].testo).toBe('Riascoltare il ritornello');
    expect(p.testi[0].grezzo).toContain('月亮出来了');
    expect(p.progressi[0]).toMatchObject({ id: 'v-dQw4w9WgXcQ', volte: 1 });
    expect([p.tema, p.pinyin, p.interessi]).toEqual(['light', false, ['cucina', 'storia']]);
    expect(p.scartati).toEqual([]);
    expect(quantiV1(p)).toBeGreaterThan(10);
  });
  it('trasforma parole (con tutti i contesti), frasi e bozze in arrivi validi per Studio', () => {
    const a = daBrowser().arrivi;
    expect(a.map((x) => [x.tipo, x.zh])).toEqual([
      ['frase', '外面下雨了。'],
      ['parola', '饺子'],
      ['parola', '饺子'],
      ['parola', '月亮'],
    ]);
    expect(a[1]).toMatchObject({
      pinyin: 'jiǎo zi',
      glossaEn: 'dumpling',
      frase: '我喜欢吃饺子。',
      fraseIt: 'Mi piacciono i ravioli.',
      fonte: { contenutoId: 'v-dQw4w9WgXcQ', ms: 12500 },
    });
    for (const x of a) expect(leggiArrivo(x)).toEqual(x);
  });
  it('il file di backup dà lo stesso risultato (tranne i testi, che la versione 1 non salvava nel backup)', () => {
    const f = leggiV1(v1.backup);
    expect({ ...f, testi: [] }).toEqual({ ...daBrowser(), testi: [] });
  });
  it('ripeterla dà gli stessi identificativi, e dati rovinati non la bloccano', () => {
    expect(daBrowser()).toEqual(daBrowser());
    expect(quantiV1(leggiV1({ library: { contents: [null, 3, {}], saves: 'x' }, feed: 7 }))).toBe(
      0,
    );
    expect(quantiV1(leggiV1(null))).toBe(0);
  });
});
