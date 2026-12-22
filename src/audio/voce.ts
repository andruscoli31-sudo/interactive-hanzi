// Voce sintetica del dispositivo, sempre dichiarata come tale. Nell'APK usa il motore vocale di Android.
import { impostazioni } from '../dati/stato';

interface TtsNativo {
  speak(o: { text: string; lang: string; rate: number; volume: number }): Promise<void>;
  stop(): Promise<void>;
}
const nativo = (): TtsNativo | null =>
  (globalThis as unknown as { Capacitor?: { Plugins?: { TextToSpeech?: TtsNativo } } }).Capacitor
    ?.Plugins?.TextToSpeech ?? null;

export const puoParlare = (): boolean =>
  !!nativo() ||
  (typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window);
export const vociCinesi = (): SpeechSynthesisVoice[] =>
  typeof window !== 'undefined' && 'speechSynthesis' in window
    ? window.speechSynthesis
        .getVoices()
        .filter((v) => /^(zh|cmn)/i.test(v.lang) && !/HK|yue/i.test(v.lang))
    : [];

let giro = 0;
/** Legge un testo; la promessa è vera se la lettura è arrivata in fondo. */
export async function parla(testo: string, velocita?: number): Promise<boolean> {
  const i = impostazioni.get();
  const mio = ++giro;
  const rate = velocita ?? i.velVoce;
  if (!testo.trim() || !i.volVoce) return false;
  const n = nativo();
  if (n) {
    try {
      await n.stop();
      await n.speak({ text: testo, lang: 'zh-CN', rate, volume: i.volVoce / 100 });
      return mio === giro;
    } catch {
      return false;
    }
  }
  if (!puoParlare()) return false;
  return new Promise((ok) => {
    const s = window.speechSynthesis;
    s.cancel();
    const u = new SpeechSynthesisUtterance(testo);
    u.lang = 'zh-CN';
    u.rate = rate;
    u.volume = i.volVoce / 100;
    const v = vociCinesi().find((x) => x.voiceURI === i.voce) ?? vociCinesi()[0];
    if (v) u.voice = v;
    u.onend = () => ok(mio === giro);
    u.onerror = () => ok(false);
    s.speak(u);
  });
}
export function zitta(): void {
  giro++;
  void nativo()?.stop();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}
