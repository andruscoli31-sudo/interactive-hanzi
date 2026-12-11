// Modello unico del dettaglio di un contenuto (FASE 3 rettificata): parti opzionali, nessun layout per tipologia.
//   media    – lettore da mostrare (YouTube incorporabile, file audio se la fonte lo dà), oppure null
//   segments – testo come elenco di segmenti {id, text, start|null, end|null, translation, paragraph}, oppure null
//   actions  – «Aggiungi alle bozze» e il rimando al sito (YouTube per i video)
// Il dettaglio e la trascrizione accettano qualunque elenco di segmenti senza dare per scontato che abbiano un orario.
// Logica senza DOM: tests/content-model.test.js.
import { videoIdFromUrl } from '../youtube/content.js';
import { findActiveCue } from '../media/sync.js';
import { splitSentences } from '../feed/article.js';

/** Segmenti dai sottotitoli (cue con orario). */
export function segmentsFromCues(cues) {
  return cues.map((c, i) => ({
    id: c.id ?? `c${i}`,
    text: c.text,
    start: Number.isFinite(c.start) ? c.start : null,
    end: Number.isFinite(c.end) ? c.end : null,
    translation: c.translation ?? null,
    paragraph: null,
  }));
}

/** Segmenti senza orario: un paragrafo → una o più frasi. */
export function segmentsFromParagraphs(paragraphs) {
  const out = [];
  paragraphs.forEach((p, pi) => {
    splitSentences(p).forEach((text, si) =>
      out.push({
        id: `p${pi}s${si}`,
        text,
        start: null,
        end: null,
        translation: null,
        paragraph: pi,
      }),
    );
  });
  return out;
}

/** Testo di una canzone incollato: ogni riga non vuota è un paragrafo (le righe si leggono una sotto l'altra). */
export function lyricsToParagraphs(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

const hasTimes = (segments) => segments.length > 0 && segments.every((s) => s.start != null);

/**
 * @param card       {type, title, url, excerpt, mediaUrl?}
 * @param subtitles  cue già lette da SRT/VTT, oppure null
 * @param lyrics     testo incollato (canzone), oppure null
 * @param article    paragrafi estratti dalla funzione `feed`, oppure null
 */
export function buildModel({ card, subtitles = null, lyrics = null, article = null }) {
  const videoId = videoIdFromUrl(card.url);
  const media = videoId
    ? { kind: 'youtube', videoId }
    : card.mediaUrl
      ? { kind: 'audio', url: card.mediaUrl }
      : null;

  let segments = null;
  let source = null;
  if (subtitles?.length) {
    segments = segmentsFromCues(subtitles);
    source = 'subtitles';
  } else if (lyrics && lyricsToParagraphs(lyrics).length) {
    segments = segmentsFromParagraphs(lyricsToParagraphs(lyrics));
    source = 'lyrics';
  } else if (article?.length) {
    segments = segmentsFromParagraphs(article);
    source = 'article';
  } else if (card.excerpt) {
    segments = segmentsFromParagraphs([card.excerpt]);
    source = 'excerpt';
  }
  if (segments && !segments.length) {
    segments = null;
    source = null;
  }

  return {
    media,
    segments,
    source,
    timed: segments ? hasTimes(segments) : false,
    actions: {
      draft: true,
      site: card.url
        ? { url: card.url, label: videoId ? 'Apri su YouTube' : 'Apri sul sito' }
        : null,
    },
  };
}

/** Indice del segmento attivo al tempo `ms`; -1 se non c'è (e sempre -1 senza orari). */
export function activeSegmentAt(segments, ms) {
  if (!segments?.length || !hasTimes(segments)) return -1;
  return findActiveCue(segments, ms);
}

/** Posizione (ms) a cui portare la riproduzione toccando una riga; null se la riga non ha orario (nessuna riproduzione). */
export function seekTargetOf(segment) {
  return segment && Number.isFinite(segment.start) ? segment.start : null;
}

/** Dati per la bozza di una frase scelta (anche su più righe): frase, fonte e indirizzo vengono dal contenuto. */
export function sentenceDraft(text, content) {
  return {
    kind: 'sentence',
    text: String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
    content: {
      id: content.id,
      type: content.type,
      title: content.title,
      url: content.url ?? null,
      source: content.source ?? null,
    },
  };
}
