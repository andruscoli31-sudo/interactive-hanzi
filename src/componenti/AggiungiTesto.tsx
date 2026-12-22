// Foglio per dare un testo a un contenuto: incolla da YouTube, file SRT/VTT/LRC, ricerca su LRCLIB per le canzoni.
import { FileUp, Search } from 'lucide-react';
import { useState } from 'react';
import { orario } from '../core/sottotitoli';
import { nudo, salva, salvaTesto } from '../dati/azioni';
import { db } from '../dati/stato';
import type { Contenuto, Testo } from '../dati/tipi';
import { avvisa, errore } from '../app/avvisi';
import { semplifica } from '../app/semplifica';
import { suona } from '../audio/suoni';
import { Foglio, Interruttore } from './base';

interface Brano {
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}
export function AggiungiTesto({
  c,
  testo,
  chiudi,
}: {
  c: Contenuto;
  testo: Testo | null;
  chiudi: () => void;
}) {
  const [t, setT] = useState('');
  const [facile, setFacile] = useState(true);
  const [lavoro, setLavoro] = useState(false);
  const [cerca, setCerca] = useState(() =>
    (
      /[《「『"]([^》」』"]+)/.exec(nudo(c.titolo))?.[1] ??
      nudo(c.titolo).replace(/[【[(（].*?[】\])）]/g, '')
    )
      .slice(0, 40)
      .trim(),
  );
  const [brani, setBrani] = useState<Brano[] | null>(null);
  const usaTesto = async (grezzo: string, origine: Testo['origine']) => {
    setLavoro(true);
    try {
      const n = await salvaTesto(c.id, facile ? await semplifica(grezzo) : grezzo, origine);
      if (!(await db.salvati.get(c.id))) await salva(c);
      suona('salva');
      avvisa(`${n.righe.length} righe pronte`);
      chiudi();
    } catch (e) {
      errore(e);
    } finally {
      setLavoro(false);
    }
  };
  return (
    <Foglio titolo="Aggiungi il testo" chiudi={chiudi}>
      <div className="pila">
        {c.tipo === 'musica' && (
          <form
            className="pila"
            onSubmit={(e) => {
              e.preventDefault();
              setLavoro(true);
              fetch(`https://lrclib.net/api/search?${new URLSearchParams({ q: cerca })}`)
                .then((r) =>
                  r.ok
                    ? (r.json() as Promise<Brano[]>)
                    : Promise.reject(new Error('Il servizio dei testi non risponde.')),
                )
                .then((b) =>
                  setBrani(
                    b
                      .filter((x) => /[㐀-鿿]/.test(x.syncedLyrics ?? x.plainLyrics ?? ''))
                      .slice(0, 8),
                  ),
                )
                .catch(errore)
                .finally(() => setLavoro(false));
            }}
          >
            <label className="campo">
              <span>Titolo e cantante</span>
              <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} />
            </label>
            <button className="btn giada" disabled={lavoro || !cerca.trim()}>
              <Search aria-hidden />
              Cerca su LRCLIB
            </button>
            {brani?.length === 0 && (
              <p>
                Nessun testo trovato. Prova con titolo e cantante in cinese, oppure incollalo qui
                sotto.
              </p>
            )}
            {!!brani?.length && (
              <ul className="elenco">
                {brani.map((b) => (
                  <li key={b.id}>
                    <button
                      type="button"
                      className="voce"
                      disabled={lavoro}
                      onClick={() => void usaTesto(b.syncedLyrics ?? b.plainLyrics ?? '', 'lrclib')}
                    >
                      <span className="cresce">
                        <b lang="zh">{b.trackName}</b>
                        <span className="grigio piccolo" style={{ display: 'block' }}>
                          {b.artistName}, {orario(b.duration * 1000)},{' '}
                          {b.syncedLyrics ? 'con i tempi' : 'senza tempi'}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
        )}
        {c.video && c.tipo !== 'musica' && (
          <ol
            className="pila"
            style={{ gap: '0.4rem', listStyle: 'decimal', paddingLeft: '1.3rem' }}
          >
            <li>
              <a href={c.url ?? '#'} target="_blank" rel="noreferrer">
                Apri il video su YouTube
              </a>{' '}
              dal computer o dal browser.
            </li>
            <li>Sotto il titolo tocca «…altro», poi «Mostra trascrizione».</li>
            <li>Scegli il cinese, seleziona tutto il testo con i tempi e copialo.</li>
            <li>Torna qui e incollalo.</li>
          </ol>
        )}
        <label className="campo">
          <span>Testo in cinese</span>
          <textarea
            value={t}
            onChange={(e) => setT(e.target.value)}
            placeholder={'0:03\n大家好！\n0:06\n今天我们去…'}
            lang="zh"
          />
        </label>
        <Interruttore
          nome="Converti in caratteri semplificati"
          acceso={facile}
          cambia={setFacile}
        />
        <button
          className="btn pieno"
          disabled={lavoro || !t.trim()}
          onClick={() => void usaTesto(t, 'incollato')}
        >
          {lavoro ? 'Preparo le parole…' : 'Usa questo testo'}
        </button>
        <label className="btn vuoto">
          <FileUp aria-hidden />
          Carica un file SRT, VTT o LRC
          <input
            type="file"
            accept=".srt,.vtt,.lrc,.txt,text/*"
            className="solo-voce"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void f.text().then((x) => usaTesto(x, 'file'), errore);
            }}
          />
        </label>
        {testo && testo.origine !== 'app' && (
          <button
            className="btn testo"
            onClick={() =>
              void db.testi
                .delete(c.id)
                .then(
                  () => (
                    avvisa('Testo tolto', { nome: 'Annulla', fai: () => void db.testi.put(testo) }),
                    chiudi()
                  ),
                )
            }
          >
            Togli il testo attuale
          </button>
        )}
        <p className="grigio piccolo">
          Il testo resta nel tuo archivio personale: non viene pubblicato.
        </p>
      </div>
    </Foglio>
  );
}
