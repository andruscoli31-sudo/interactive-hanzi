// Vetrina per la Home di Hanzi Studio: i contenuti consigliati oggi, scritti nel deposito comune.
import { useEffect } from 'react';
import type { Consiglio } from '../core/consigli';
import { nudo, pinyinDi } from '../dati/azioni';
import { ponte } from '../dati/stato';

export function useVetrina(apertura: Consiglio | undefined, resto: readonly Consiglio[]): void {
  useEffect(() => {
    if (!apertura) return;
    const voci = [apertura, ...resto].slice(0, 5).map((r) => ({
      id: r.c.id,
      titolo: nudo(r.c.titolo),
      pinyin: pinyinDi(r.c.titolo),
      editore: r.c.editore,
      tipo: r.c.tipo,
      img: r.c.img,
      percento: r.percento,
      parole: r.parole,
    }));
    void (async () => {
      const prima = await ponte.db.vetrina.get('oggi');
      if (JSON.stringify(prima?.voci) === JSON.stringify(voci)) return;
      await ponte.db.vetrina.put({ id: 'oggi', il: new Date().toISOString(), voci });
      ponte.avvisa();
    })().catch(() => undefined);
  }, [apertura, resto]);
}
