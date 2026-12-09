import { readFileSync } from 'node:fs';
import { themeTokens } from '../src/design/css.js';
import { contrast } from '../src/design/contrast.js';
import { buildPairs } from '../src/design/contrast-pairs.js';

const themes = themeTokens(readFileSync('src/styles/tokens.css', 'utf8'));
let failed = 0;
for (const [name, t] of Object.entries(themes)) {
  console.log(`\n== Tema ${name}`);
  for (const p of buildPairs()) {
    const r = contrast(t[p.fg], t[p.bg]);
    const ok = r >= p.min;
    if (!ok) failed++;
    console.log(
      `${ok ? 'OK  ' : 'FAIL'} ${r.toFixed(2).padStart(5)} (min ${p.min})  ${p.fg} su ${p.bg}  – ${p.use}`,
    );
  }
}
process.exit(failed ? 1 : 0);
