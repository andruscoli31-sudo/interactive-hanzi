// Contenuti di prova inclusi nell'app (la PARTE 6 porterà fonti e feed reali).
// 'demo': audio sintetico + sottotitoli SRT locali. 'demo-esterno': simula un video non incorporabile.
export const CATALOG = {
  demo: {
    id: 'demo',
    type: 'audio',
    title: 'Lezione di prova: presentazioni',
    source: 'Interactive Hanzi (contenuto di prova)',
    mediaUrl: 'demo/lezione.wav',
    subtitlesUrl: 'demo/lezione.srt',
  },
  'demo-esterno': {
    id: 'demo-esterno',
    type: 'video',
    title: 'Video di prova non incorporabile',
    source: 'Esempio di collegamento esterno',
    provider: 'external',
    url: 'https://example.com/video-di-prova',
    subtitlesUrl: 'demo/lezione.srt',
  },
};

export const getContent = (id) => CATALOG[id] ?? null;

// File aperti dal dispositivo: vivono solo nella sessione corrente (gli indirizzi blob non sopravvivono al ricaricamento).
const LOCAL = new Map();
export const registerLocal = (content) => LOCAL.set(content.id, content);
// Video YouTube: ricostruiti dall'id (#leggi/yt-<id>) con i dati ricordati nel dispositivo.
let youtubeResolver = null;
export const setYouTubeResolver = (fn) => (youtubeResolver = fn);
export const findContent = (id) =>
  CATALOG[id] ?? LOCAL.get(id) ?? (youtubeResolver ? youtubeResolver(id) : null);

/** Costruisce un contenuto da file scelti: un media (audio/video) e, se c'è, un SRT/VTT. */
export async function contentFromFiles(files, makeUrl = (f) => URL.createObjectURL(f)) {
  const list = [...files];
  const subFile = list.find((f) => /\.(srt|vtt)$/i.test(f.name));
  const mediaFile = list.find(
    (f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|wav|ogg|mp4|webm)$/i.test(f.name),
  );
  if (!mediaFile)
    return { error: 'Scegli un file audio o video (puoi sceglierlo insieme ai sottotitoli).' };
  const safe = mediaFile.name.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
  const url = makeUrl(mediaFile);
  const isVideo = mediaFile.type.startsWith('video/') || /\.(mp4|webm)$/i.test(mediaFile.name);
  const content = {
    id: `locale-${safe}-${mediaFile.size}`,
    type: isVideo ? 'video' : 'audio',
    title: mediaFile.name.replace(/\.[^.]+$/, ''),
    source: 'File sul dispositivo',
    mediaUrl: url,
    objectUrl: url,
    subtitlesText: subFile ? await subFile.text() : '',
  };
  return { content };
}
