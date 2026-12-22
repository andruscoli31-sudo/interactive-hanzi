// Confronto del dettato, carattere per carattere (distanza di modifica con percorso). Logica pura.
export interface Segno {
  c: string;
  esito: 'giusto' | 'mancante' | 'di troppo';
}
const soloZh = (s: string) => [...s].filter((x) => /[㐀-鿿\p{L}\p{N}]/u.test(x));
export function confronta(atteso: string, scritto: string): { segni: Segno[]; percento: number } {
  const a = soloZh(atteso.toLowerCase());
  const b = soloZh(scritto.toLowerCase());
  const d = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      d[i][j] = a[i] === b[j] ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
  const segni: Segno[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      segni.push({ c: a[i], esito: 'giusto' });
      i++;
      j++;
    } else if (j < b.length && (i === a.length || d[i][j + 1] >= d[i + 1][j]))
      segni.push({ c: b[j++], esito: 'di troppo' });
    else segni.push({ c: a[i++], esito: 'mancante' });
  }
  return {
    segni,
    percento: a.length ? Math.round((d[0][0] / Math.max(a.length, b.length)) * 100) : 0,
  };
}
