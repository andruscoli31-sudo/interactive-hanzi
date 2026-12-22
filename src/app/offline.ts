// Preparazione all'uso senza rete: apre dizionario, segmentatore, letture e caratteri così il service worker li conserva.
import { annota, vociDi } from './lessico';

export async function preparaOffline(): Promise<void> {
  const b = import.meta.env.BASE_URL;
  await Promise.all([
    vociDi('你好'),
    annota(['你好']),
    ...['data/letture.json', 'data/catalogo.json', 'data/libreria.json', 'dict/hsk.json'].map((f) =>
      fetch(b + f),
    ),
    document.fonts?.load('700 20px "Noto Serif SC Variable"', '今天我们去茶馆喝茶'),
    import('opencc-js/t2cn'),
  ]);
  await navigator.storage?.persist?.().catch(() => false);
}
