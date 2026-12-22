// Dai caratteri tradizionali ai semplificati (OpenCC, Apache 2.0), caricato solo quando serve.
let f: Promise<(t: string) => string> | null = null;
export const semplifica = (t: string): Promise<string> =>
  (f ??= import('opencc-js/t2cn').then((m) => m.Converter({ from: 't', to: 'cn' }))).then((g) =>
    g(t),
  );
