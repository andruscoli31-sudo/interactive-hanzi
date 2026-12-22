// Aggiunto alle pagine solo dentro l'APK: voce sintetica, salvataggio dei file e niente service worker (i file sono già sul telefono).
(() => {
  const P = globalThis.Capacitor?.Plugins;
  if (!globalThis.Capacitor?.isNativePlatform?.() || !P) return;

  try {
    delete Navigator.prototype.serviceWorker;
  } catch {
    /* resta: l'app funziona lo stesso */
  }

  // La WebView di Android non ha la voce del browser: si offre la stessa interfaccia sopra il motore del telefono.
  if (P.TextToSpeech && !('speechSynthesis' in window)) {
    let giro = 0;
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        Object.assign(this, { text, lang: 'zh-CN', rate: 1, volume: 1, pitch: 1, voice: null });
      }
    };
    window.speechSynthesis = {
      speaking: false,
      getVoices: () => [
        { name: 'Voce del telefono', lang: 'zh-CN', voiceURI: 'telefono', default: true },
      ],
      addEventListener() {},
      removeEventListener() {},
      cancel() {
        giro++;
        this.speaking = false;
        void P.TextToSpeech.stop().catch(() => {});
      },
      speak(u) {
        const mio = ++giro;
        this.speaking = true;
        u.onstart?.({});
        P.TextToSpeech.speak({
          text: u.text,
          lang: u.lang || 'zh-CN',
          rate: u.rate,
          volume: u.volume,
        }).then(
          () => {
            if (mio !== giro) return;
            this.speaking = false;
            u.onend?.({});
          },
          () => u.onerror?.({ error: 'synthesis-failed' }),
        );
      },
    };
  }

  // «Scarica»: la WebView ignora i link a file creati dalla pagina. Si scrive il file e si apre «Condividi».
  const salva = async (a) => {
    const b = await (await fetch(a.href)).blob();
    const data = await new Promise((ok, ko) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(',')[1]);
      r.onerror = () => ko(r.error);
      r.readAsDataURL(b);
    });
    const { uri } = await P.Filesystem.writeFile({
      path: a.download || 'hanzi.json',
      data,
      directory: 'CACHE',
    });
    await P.Share.share({ title: a.download, files: [uri] });
  };
  const daSalvare = (a) => a?.hasAttribute?.('download') && /^(blob|data):/.test(a.href);
  const errore = (e) => {
    if (!/cancel/i.test(String(e?.message))) alert(`Il file non si è salvato: ${e?.message ?? e}`);
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (daSalvare(this)) salva({ href: this.href, download: this.download }).catch(errore);
    else click.call(this);
  };
  addEventListener(
    'click',
    (e) => {
      const a = e.target?.closest?.('a[download]');
      if (!e.isTrusted || !daSalvare(a)) return;
      e.preventDefault();
      salva({ href: a.href, download: a.download }).catch(errore);
    },
    true,
  );
})();
