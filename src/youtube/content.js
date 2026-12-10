// Video YouTube nel lettore (PARTE 12): identificatori, dati ricordati nel dispositivo (titolo, canale, sottotitoli
// portati dall'utente). YouTube non offre i sottotitoli con la sola chiave pubblica: li porta l'utente (SRT/VTT).
// Test: tests/youtube-client.test.js.
export const YT_KEY = 'ih.yt';
const MAX_VIDEOS = 30;
const MAX_SUBS = 500_000; // caratteri per video
const ID = /^[A-Za-z0-9_-]{11}$/;

export const contentIdFor = (videoId) => `yt-${videoId}`;
export const videoIdFromContentId = (id) => {
  const m = /^yt-([A-Za-z0-9_-]{11})$/.exec(String(id ?? ''));
  return m ? m[1] : null;
};

/** Indirizzo YouTube (watch, youtu.be, embed, shorts) → id del video, o null. */
export function videoIdFromUrl(input) {
  let u;
  try {
    u = new URL(String(input).trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (['youtube.com', 'youtube-nocookie.com'].includes(host)) {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = /^\/(?:embed|shorts|live)\/([^/]+)/.exec(u.pathname);
      id = m?.[1] ?? null;
    }
  }
  return id && ID.test(id) ? id : null;
}

export const watchUrl = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;

export function createYtStore(storage) {
  let data = { videos: {} };
  try {
    const raw = JSON.parse(storage?.getItem(YT_KEY) ?? 'null');
    if (raw?.videos && typeof raw.videos === 'object') data = { videos: raw.videos };
  } catch {
    /* dati guasti: si riparte */
  }
  const commit = () => {
    const ids = Object.keys(data.videos);
    if (ids.length > MAX_VIDEOS) {
      ids
        .sort((a, b) => (data.videos[a].used ?? 0) - (data.videos[b].used ?? 0))
        .slice(0, ids.length - MAX_VIDEOS)
        .forEach((k) => delete data.videos[k]);
    }
    try {
      storage?.setItem(YT_KEY, JSON.stringify(data));
    } catch {
      /* spazio esaurito: resta in memoria */
    }
  };
  return {
    get: (id) => data.videos[id] ?? null,
    remember(id, { title, channel } = {}, now = Date.now()) {
      if (!ID.test(id)) return;
      const v = data.videos[id] ?? {};
      data.videos[id] = {
        ...v,
        ...(title ? { title: String(title).slice(0, 200) } : {}),
        ...(channel ? { channel: String(channel).slice(0, 100) } : {}),
        used: now,
      };
      commit();
    },
    /** @returns {{ok:boolean, error?:string}} */
    setSubtitles(id, text, now = Date.now()) {
      if (!ID.test(id)) return { ok: false, error: 'Video non valido.' };
      const t = String(text ?? '');
      if (t.length > MAX_SUBS)
        return { ok: false, error: 'Il file dei sottotitoli è troppo grande.' };
      data.videos[id] = { ...(data.videos[id] ?? {}), subs: t, used: now };
      commit();
      return { ok: true };
    },
  };
}

/** Contenuto per il lettore a partire dall'id del video e da ciò che si è ricordato. */
export function contentForVideo(videoId, store) {
  const v = store?.get(videoId) ?? {};
  return {
    id: contentIdFor(videoId),
    type: 'video',
    provider: 'youtube',
    videoId,
    title: v.title ?? 'Video di YouTube',
    source: v.channel ? `YouTube · ${v.channel}` : 'YouTube',
    url: watchUrl(videoId),
    ...(v.subs ? { subtitlesText: v.subs } : {}),
  };
}
