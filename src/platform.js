// Differenze tra browser e app Android (Capacitor): salvataggio di file e rilevamento della piattaforma.
// Nel browser un file si scarica con un collegamento; nell'app Android il download da blob non esiste,
// quindi si scrive il file nella cache dell'app e si apre il pannello di condivisione.

export const isNativeApp = (win = globalThis) => Boolean(win.Capacitor?.isNativePlatform?.());

/**
 * Consegna un file di testo all'utente.
 * @returns {Promise<'download'|'share'>}
 */
export async function saveTextFile(win, name, text, mime = 'application/json') {
  if (isNativeApp(win)) {
    const { Filesystem, Share } = win.Capacitor.Plugins ?? {};
    if (!Filesystem || !Share)
      throw new Error('Condivisione dei file non disponibile in questa app.');
    const written = await Filesystem.writeFile({
      path: name,
      data: text,
      directory: 'CACHE',
      encoding: 'utf8',
    });
    await Share.share({ title: name, url: written.uri, dialogTitle: 'Salva il backup' });
    return 'share';
  }
  const url = win.URL.createObjectURL(new win.Blob([text], { type: mime }));
  const a = win.document.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  win.document.body.append(a);
  a.click();
  a.remove();
  win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
  return 'download';
}

/** Apre un indirizzo esterno: nel browser in una nuova scheda, nell'app Android nel browser di sistema. */
export function openExternal(win, url) {
  if (isNativeApp(win) && win.Capacitor.Plugins?.Browser) {
    return win.Capacitor.Plugins.Browser.open({ url });
  }
  win.open(url, '_blank', 'noopener,noreferrer');
  return Promise.resolve();
}
