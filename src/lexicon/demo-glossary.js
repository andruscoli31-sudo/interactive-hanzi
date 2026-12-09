// Glossario MINIMO della lezione di prova (scritto per questo progetto, non proviene da dizionari).
// Provvisorio: la PARTE 5 lo sostituisce con CC-CEDICT. Chiavi = parole come le separa annotate().
export const DEMO_GLOSSARY = {
  你好: 'ciao',
  我: 'io',
  叫: 'chiamarsi',
  小明: 'Xiǎo Míng (nome proprio)',
  你: 'tu',
  叫什么: 'come ti chiami (叫 chiamarsi + 什么 cosa)',
  什么: 'che cosa',
  名字: 'nome',
  我是: 'io sono (我 io + 是 essere)',
  是: 'essere',
  学生: 'studente',
  学习: 'studiare',
  中文: 'lingua cinese',
  今天: 'oggi',
  天气: 'tempo (meteorologico)',
  很: 'molto',
  很好: 'molto bene (很 molto + 好 buono)',
  好: 'buono, bene',
  我们: 'noi',
  去: 'andare',
  银行: 'banca',
  然后: 'poi, dopodiché',
  饭店: 'ristorante, albergo',
  你想: 'tu vuoi (你 tu + 想 volere)',
  想: 'volere, pensare',
  喝茶: 'bere tè',
  还是: 'oppure (nelle domande)',
  咖啡: 'caffè',
  喜欢: 'piacere, amare',
  谢谢: 'grazie',
};

/**
 * Significato di una parola. Se non è nel glossario prova a comporla da parti note (la separazione in parole
 * può cambiare da un browser all'altro): «很好» → «molto + buono». Altrimenti null.
 */
export function lookup(word) {
  if (word in DEMO_GLOSSARY) return DEMO_GLOSSARY[word];
  const chars = [...word];
  const parts = [];
  for (let i = 0; i < chars.length;) {
    let len = chars.length - i;
    while (len > 0 && !(chars.slice(i, i + len).join('') in DEMO_GLOSSARY)) len--;
    if (!len) return null;
    parts.push(DEMO_GLOSSARY[chars.slice(i, i + len).join('')].split(' (')[0]);
    i += len;
  }
  return parts.length > 1 ? parts.join(' + ') : (parts[0] ?? null);
}
