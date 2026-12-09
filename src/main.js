import { initApp } from './app.js';
import { isNativeApp } from './platform.js';

initApp();

// Nell'app Android i file sono già dentro il pacchetto: il service worker (cache della PARTE 11) non serve.
if ('serviceWorker' in navigator && !isNativeApp(window)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
