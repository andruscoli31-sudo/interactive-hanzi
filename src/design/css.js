// Mini parser CSS (senza annidamento oltre @media) per leggere token e regole nei test.

export function parseCss(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const walk = (text, media) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open === -1) break;
      const selector = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') depth--;
        j++;
      }
      const body = text.slice(open + 1, j - 1);
      if (selector.startsWith('@media')) walk(body, selector);
      else rules.push({ selector, body, media });
      i = j;
    }
  };
  walk(src, null);
  return rules;
}

export function declarations(body) {
  // Le virgolette dentro url("data:...") contengono ';': si separa sul ';' fuori dalle parentesi.
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of body) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => {
      const k = d.indexOf(':');
      return [d.slice(0, k).trim(), d.slice(k + 1).trim()];
    });
}

/** Restituisce { dark: {--token: valore}, light: {...} } risolvendo var(). */
export function themeTokens(css) {
  const rules = parseCss(css).filter((r) => !r.media);
  const collect = (selectors) => {
    const t = {};
    for (const r of rules) {
      if (r.selector.split(',').some((s) => selectors.includes(s.trim()))) {
        for (const [k, v] of declarations(r.body)) if (k.startsWith('--')) t[k] = v;
      }
    }
    return t;
  };
  const dark = collect([':root', "[data-theme='dark']"]);
  const light = { ...dark, ...collect(["[data-theme='light']"]) };
  const resolve = (t) => {
    const get = (v, depth = 0) =>
      depth > 8 ? v : v.replace(/var\((--[\w-]+)\)/g, (_, n) => get(t[n] ?? '', depth + 1));
    return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, get(v)]));
  };
  return { dark: resolve(dark), light: resolve(light) };
}
