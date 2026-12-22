// Telaio dell'app: rotte, barra, mini player, avvisi, fogli globali, aggiornamento e percorso guidato.
import {
  Archive,
  BookOpenText,
  CircleUser,
  Coffee,
  Compass,
  Pause,
  Play,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import type { ComponentType } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import * as P from '../audio/player';
import { suona } from '../audio/suoni';
import { FoglioRaccolte } from '../componenti/FoglioRaccolte';
import { Percorso } from '../componenti/Percorso';
import { Foto } from '../componenti/base';
import { daRaccogliere } from '../componenti/elenchi';
import { VOCI_BARRA } from '../dati/impostazioni';
import type { VoceBarra } from '../dati/impostazioni';
import { nudo } from '../dati/azioni';
import { crea, ponte, useDeposito, useImpostazioni } from '../dati/stato';
import { Aggiungi } from '../pagine/Aggiungi';
import { Benvenuto } from '../pagine/Benvenuto';
import { Cerca } from '../pagine/Cerca';
import { Diario } from '../pagine/Diario';
import { Guida } from '../pagine/Guida';
import { Io } from '../pagine/Io';
import { Lettore } from '../pagine/Lettore';
import { ParolaPagina } from '../pagine/Parola';
import { Raccolte } from '../pagine/Raccolte';
import { Sala } from '../pagine/Sala';
import { Letture, Libreria, Scopri } from '../pagine/Scopri';
import { avviso } from './avvisi';
import { useVivo } from './agganci';

/** Funzione che applica l'aggiornamento, quando ce n'è uno pronto. */
export const aggiornamento = crea<(() => void) | null>(null);

const ICONE: Record<VoceBarra, [string, ComponentType<{ 'aria-hidden'?: boolean }>]> = {
  sala: ['/', Coffee],
  scopri: ['/scopri', Compass],
  letture: ['/letture', BookOpenText],
  raccolte: ['/raccolte', Archive],
  io: ['/io', CircleUser],
  cerca: ['/cerca', Search],
  arrivi: ['/inviate', Send],
};
const posizioni = new Map<string, number>();
/** Torna dov'eri nella pagina quando torni indietro. */
function Scorrimento() {
  const l = useLocation();
  useEffect(() => {
    const y = posizioni.get(l.key) ?? 0;
    // Le liste si disegnano un attimo dopo: si riprova per poco.
    let n = 0;
    const t = setInterval(() => {
      scrollTo(0, y);
      if (Math.abs(scrollY - y) < 4 || ++n > 12) clearInterval(t);
    }, 40);
    scrollTo(0, y);
    const f = () => posizioni.set(l.key, scrollY);
    addEventListener('scroll', f, { passive: true });
    const stop = () => clearInterval(t);
    addEventListener('pointerdown', stop, { once: true });
    addEventListener('wheel', stop, { once: true, passive: true });
    return () => {
      clearInterval(t);
      removeEventListener('scroll', f);
      removeEventListener('pointerdown', stop);
      removeEventListener('wheel', stop);
    };
  }, [l.key]);
  return null;
}
function VecchioLink() {
  // Compatibilità con «Approfondisci» della vecchia Hanzi: ?q=<parola> sulla prima pagina.
  const l = useLocation();
  const q = new URLSearchParams(l.search).get('q');
  return q ? <Navigate to={`/parola/${encodeURIComponent(q)}`} replace /> : <Sala />;
}
export function App() {
  const i = useImpostazioni();
  const l = useLocation();
  const s = useDeposito(P.player);
  const a = useDeposito(avviso);
  const r = useDeposito(daRaccogliere);
  const agg = useDeposito(aggiornamento);
  const inAttesa = useVivo(() => ponte.inAttesa().then((x) => x.length), [], 0);
  const leggendo = l.pathname.startsWith('/leggi/');
  const mini =
    !!s.contenuto &&
    s.motore === 'audio' &&
    !(leggendo && l.pathname === `/leggi/${encodeURIComponent(s.contenuto.id)}`);
  useEffect(() => {
    document.title = 'Interactive Hanzi';
  }, [l.pathname]);
  if (i.tutorial === 'da-fare') return <Benvenuto />;
  return (
    <>
      <a href="#contenuto" className="solo-voce">
        Vai al contenuto
      </a>
      <Scorrimento />
      <main id="contenuto" className={`telaio${mini ? ' con-mini' : ''}`}>
        <Routes>
          <Route path="/" element={<VecchioLink />} />
          <Route path="/scopri" element={<Scopri />} />
          <Route path="/letture" element={<Letture />} />
          <Route path="/libreria" element={<Libreria />} />
          <Route path="/raccolte" element={<Raccolte />} />
          <Route path="/raccolte/:id" element={<Raccolte />} />
          <Route path="/inviate" element={<Navigate to="/raccolte?vedi=inviate" replace />} />
          <Route path="/cerca" element={<Cerca />} />
          <Route path="/aggiungi" element={<Aggiungi />} />
          <Route path="/parola/:zh" element={<ParolaPagina />} />
          <Route path="/leggi/:id" element={<Lettore key={l.pathname} />} />
          <Route path="/io" element={<Io />} />
          <Route path="/io/diario" element={<Diario />} />
          <Route path="/guida" element={<Guida />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {mini && s.contenuto && (
        <div className="mini" role="region" aria-label="In ascolto">
          <Foto c={s.contenuto} durata={false} />
          <Link to={`/leggi/${encodeURIComponent(s.contenuto.id)}`}>
            <span className="taglia1" lang="zh" style={{ fontWeight: 600 }}>
              {nudo(s.contenuto.titolo)}
            </span>
            <span className="piccolo taglia1">{s.contenuto.editore}</span>
          </Link>
          <button
            className="tondo"
            onClick={P.alterna}
            aria-label={s.attivo ? 'Pausa' : 'Riproduci'}
          >
            {s.attivo ? (
              <Pause aria-hidden fill="currentColor" />
            ) : (
              <Play aria-hidden fill="currentColor" />
            )}
          </button>
          <button className="tondo" onClick={P.chiudi} aria-label="Chiudi l’ascolto">
            <X aria-hidden />
          </button>
        </div>
      )}
      {!leggendo && (
        <nav className="barra" aria-label="Sezioni">
          {i.barra.map((v) => {
            const [a_, I] = ICONE[v];
            return (
              <NavLink key={v} to={a_} end={a_ === '/'} onClick={() => suona('tocco')}>
                <I aria-hidden />
                {VOCI_BARRA[v]}
                {v === (i.barra.includes('arrivi') ? 'arrivi' : 'raccolte') && inAttesa > 0 && (
                  <span className="conto" aria-label={`${inAttesa} da rivedere in Studio`}>
                    {inAttesa > 99 ? '99+' : inAttesa}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      )}
      <Percorso />
      {r && <FoglioRaccolte c={r} chiudi={() => daRaccogliere.set(null)} />}
      <div aria-live="polite">
        {a ? (
          <div className="avviso-basso">
            {a.testo}
            {a.azione && (
              <button onClick={() => (a.azione!.fai(), avviso.set(null))}>{a.azione.nome}</button>
            )}
          </div>
        ) : agg ? (
          <div className="avviso-basso">
            C’è una versione nuova
            <button onClick={agg}>Aggiorna</button>
            <button onClick={() => aggiornamento.set(null)}>Dopo</button>
          </div>
        ) : null}
      </div>
    </>
  );
}
