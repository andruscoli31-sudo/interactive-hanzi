// Lettura di sottotitoli SRT e WebVTT → cue ordinate, con avvisi sui blocchi scartati. Logica pura.
//
// cue: { id, index, start, end, text, translation }   (tempi in millisecondi)
// Nei file bilingui (riga cinese + riga nella lingua dello studente) le righe senza caratteri
// cinesi diventano `translation`; il cinese resta in `text`.

const CJK = /[㐀-鿿豈-﫿]/;
const TS = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})`;
const TIMING = new RegExp(String.raw`^\s*${TS}\s*-->\s*${TS}(?:\s.*)?$`);
const DEFAULT_DURATION_MS = 2000;

const ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

function toMs(h, m, s, frac) {
  return (
    (Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s)) * 1000 + Number(frac.padEnd(3, '0')) // "5" = 500 ms, come in WebVTT
  );
}

function clean(line) {
  return line
    .replace(/\{\\[^}]*\}/g, '') // etichette ASS: {\an8}
    .replace(/<[^>]*>/g, '') // <i>, <b>, <c.nome>, <00:01.000>
    .replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, (e) => ENTITIES[e])
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSubtitles(input) {
  const warnings = [];
  const text = String(input ?? '');
  const src = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).replace(/\r\n?/g, '\n'); // toglie il BOM
  const format = /^WEBVTT/.test(src) ? 'vtt' : 'srt';
  const raw = [];

  for (const block of src.split(/\n[ \t]*\n/)) {
    const lines = block.split('\n').map((l) => l.replace(/\s+$/, ''));
    while (lines.length && lines[0] === '') lines.shift();
    if (!lines.length) continue;
    if (format === 'vtt' && /^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0])) continue;

    const at = lines.findIndex((l) => TIMING.test(l));
    if (at === -1) {
      warnings.push(`Blocco senza tempi ignorato: «${lines[0].slice(0, 40)}»`);
      continue;
    }
    const m = lines[at].match(TIMING);
    const start = toMs(m[1], m[2], m[3], m[4]);
    const end = toMs(m[5], m[6], m[7], m[8]);
    const textLines = lines
      .slice(at + 1)
      .map(clean)
      .filter(Boolean);
    if (!textLines.length) {
      warnings.push(`Cue vuota a ${start} ms ignorata`);
      continue;
    }
    const zh = textLines.filter((l) => CJK.test(l));
    const other = textLines.filter((l) => !CJK.test(l));
    raw.push({
      start,
      end,
      text: zh.length ? zh.join('') : other.join(' '),
      translation: zh.length ? other.join(' ') : '',
    });
  }

  raw.sort((a, b) => a.start - b.start);
  const cues = raw.map((c, i) => {
    let end = c.end;
    if (end <= c.start) {
      end = Math.min(raw[i + 1]?.start ?? Infinity, c.start + DEFAULT_DURATION_MS);
      warnings.push(`Cue a ${c.start} ms con fine non valida: corretta`);
    }
    return { id: `s${i}`, index: i, start: c.start, end, text: c.text, translation: c.translation };
  });
  return { format, cues, warnings };
}

export function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const mm = String(Math.floor((total % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(total % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
