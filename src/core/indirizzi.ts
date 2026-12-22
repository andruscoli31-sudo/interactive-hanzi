// Riconosce i link incollati o condivisi: YouTube, Bilibili, audio, pagina. Logica pura.
export type Indirizzo =
  | { tipo: 'youtube'; id: string; ms: number }
  | { tipo: 'bilibili'; id: string }
  | { tipo: 'audio' | 'pagina'; url: string };

export function primoLink(testo: string): string | null {
  return /https?:\/\/[^\s<>"'，。）)]+/.exec(testo)?.[0] ?? null;
}
export function riconosci(input: string): Indirizzo | null {
  const s = input.trim();
  const link =
    primoLink(s) ??
    (/^(?:www\.|m\.)?(?:youtube\.com|youtu\.be|bilibili\.com)\//.test(s) ? `https://${s}` : null);
  if (!link) return null;
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  const h = u.hostname.replace(/^(www|m|music)\./, '');
  const p = u.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (h === 'youtu.be') id = p[0] ?? null;
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com')
    id =
      p[0] === 'watch'
        ? u.searchParams.get('v')
        : ['shorts', 'embed', 'live'].includes(p[0])
          ? (p[1] ?? null)
          : null;
  if (id && /^[\w-]{11}$/.test(id))
    return {
      tipo: 'youtube',
      id,
      ms: tempo(u.searchParams.get('t') ?? u.searchParams.get('start')),
    };
  if (h === 'bilibili.com') {
    const bv = p.find((x) => /^BV[0-9A-Za-z]{10}$/.test(x));
    if (bv) return { tipo: 'bilibili', id: bv };
  }
  if (/\.(mp3|m4a|ogg|wav|aac)$/i.test(u.pathname)) return { tipo: 'audio', url: u.href };
  return { tipo: 'pagina', url: u.href };
}
function tempo(t: string | null): number {
  if (!t) return 0;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
  return m ? ((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 1000 : 0;
}
