// Avvio di Interactive Hanzi 2.
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/figtree';
import '@fontsource-variable/noto-serif-sc';
import './stile/colori.css';
import './stile/base.css';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import { aggiornamento, App } from './app/App';
import { avviaAccesso } from './app/accesso';
import { avviaStati } from './app/agganci';
import { avvisa } from './app/avvisi';
import { avviaSincro } from './app/sincro';
import { collegaDiario } from './audio/player';
import { migraDaV1, segnaPunto } from './dati/azioni';
import { aggiornaMieFonti, caricaCatalogo } from './dati/catalogo';
import { applicaAspetto, impostazioni } from './dati/stato';

applicaAspetto();
const carica = () => {
  if (impostazioni.get().carattere === 'kai') void import('lxgw-wenkai-screen-webfont/style.css');
};
carica();
impostazioni.ascolta(carica);
collegaDiario(
  (c, secondi) => void segnaPunto(c.id, { secondi }),
  (c, ms, finito) => void segnaPunto(c.id, { ms, finito }),
);
createRoot(document.getElementById('app')!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    <App />
  </BrowserRouter>,
);
avviaStati();
avviaSincro();
void avviaAccesso().catch(() => undefined);
void caricaCatalogo()
  .then(migraDaV1)
  .then((n) => n && avvisa(`Ho ritrovato i tuoi dati della versione 1: ${n} elementi`))
  .then(aggiornaMieFonti)
  .catch(() => undefined);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const aggiorna = registerSW({
    onNeedRefresh: () => aggiornamento.set(() => void aggiorna(true)),
  });
}
