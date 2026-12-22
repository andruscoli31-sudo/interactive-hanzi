// «Copia per AI» e «Incolla risposta»: traduzione italiana riga per riga con un formato fisso. Logica pura.
export function messaggioPerAi(titolo: string, righe: readonly string[], da = 0): string {
  return [
    'Traduci in italiano queste righe in cinese, una per una, in modo naturale e fedele.',
    'Rispondi SOLO con le righe numerate, con gli stessi numeri, una riga per numero, senza altro testo.',
    'Formato: 1. traduzione italiana',
    '',
    `Titolo: ${titolo}`,
    '',
    ...righe.map((r, i) => `${da + i + 1}. ${r}`),
  ].join('\n');
}
export interface EsitoAi {
  traduzioni: Map<number, string>;
  errore: string | null;
  mancanti: number[];
}
export function leggiRispostaAi(testo: string, attese: number): EsitoAi {
  const traduzioni = new Map<number, string>();
  for (const r of testo.replace(/\r/g, '').split('\n')) {
    const m = /^\s*(?:\*\*)?(\d+)\s*[.):、]\s*(?:\*\*)?\s*(.+?)\s*$/.exec(r);
    if (!m) continue;
    const n = Number(m[1]);
    if (n >= 1 && n <= attese) traduzioni.set(n - 1, m[2].replace(/\*\*/g, ''));
  }
  const mancanti = Array.from({ length: attese }, (_, i) => i + 1).filter(
    (n) => !traduzioni.has(n - 1),
  );
  const errore = traduzioni.size
    ? null
    : 'Non trovo righe numerate. La risposta deve essere del tipo «1. traduzione», una riga per numero.';
  return { traduzioni, errore, mancanti };
}
