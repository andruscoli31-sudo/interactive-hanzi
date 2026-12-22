// Prepara ogni funzione del server in un solo file da incollare nel pannello di Supabase (supabase/da-incollare). Con --prova controlla che sia aggiornato.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { rolldown } from 'rolldown';

const prova = process.argv.includes('--prova');
mkdirSync('supabase/da-incollare', { recursive: true });
for (const nome of ['feed', 'youtube']) {
  const b = await rolldown({
    input: `supabase/functions/${nome}/index.ts`,
    external: /^npm:/,
    logLevel: 'silent',
  });
  const { output } = await b.generate({ format: 'esm' });
  const testo = `// Funzione «${nome}» in un solo file: si incolla nel pannello di Supabase, Edge Functions. Generato da scripts/funzioni.mjs, non modificare a mano.\n// @ts-nocheck\n${output[0].code}`;
  const f = `supabase/da-incollare/${nome}.ts`;
  if (!prova) writeFileSync(f, testo);
  else if (!existsSync(f) || readFileSync(f, 'utf8') !== testo) {
    console.error(`${f} non è aggiornato: esegui «npm run funzioni»`);
    process.exit(1);
  }
}
