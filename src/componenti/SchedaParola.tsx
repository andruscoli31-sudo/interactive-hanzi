// Scheda di una parola toccata: lettura, significati, stato in Studio, frase, voce sintetica, invio alla casella di Hanzi Studio.
import { BookOpen, ExternalLink, Send, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { Parola } from '../core/annota';
import { sillabe } from '../core/dizionario';
import type { Voce } from '../core/dizionario';
import { livelloParola, nomeLivello } from '../core/livello';
import { inviaAStudio } from '../dati/azioni';
import { ponte } from '../dati/stato';
import type { Contenuto, Riga } from '../dati/tipi';
import { linkLemma } from '../ponte/contratto';
import { useHsk, useStati, useVivo } from '../app/agganci';
import { avvisa, errore, successo } from '../app/avvisi';
import { vociDi } from '../app/lessico';
import type { Significati } from '../app/lessico';
import { suona } from '../audio/suoni';
import { parla, puoParlare } from '../audio/voce';
import { Foglio, Stato, Zh } from './base';

export const qui = (l: { pathname: string; search: string }): string =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}${l.pathname}${l.search}`;

export function SchedaParola({
  parola,
  riga,
  indice,
  contenuto,
  ms,
  chiudi,
  ritorno,
}: {
  parola: Parola;
  riga?: Riga;
  indice?: number;
  contenuto?: Contenuto | null;
  ms?: number | null;
  chiudi: () => void;
  ritorno?: string;
}) {
  return (
    <Foglio titolo="Parola" chiudi={chiudi}>
      <CorpoParola
        key={parola.t}
        parola={parola}
        riga={riga}
        indice={indice}
        contenuto={contenuto}
        ms={ms}
        ritorno={ritorno}
      />
    </Foglio>
  );
}
export function CorpoParola({
  parola: iniziale,
  riga,
  indice,
  contenuto,
  ms,
  ritorno,
  intera,
}: {
  parola: Parola;
  riga?: Riga;
  indice?: number;
  contenuto?: Contenuto | null;
  ms?: number | null;
  ritorno?: string;
  intera?: boolean;
}) {
  const [parola, setParola] = useState(iniziale);
  const [sig, setSig] = useState<Significati | null>(null);
  const [rotto, setRotto] = useState(false);
  const [lettura, setLettura] = useState<Voce | null>(null);
  const l = useLocation();
  const stato = useStati().get(parola.t);
  const hsk = useHsk();
  const arrivi = useVivo(() => ponte.incontri(parola.t), [parola.t], []);
  const inviata = arrivi.some((a) => a.zh === parola.t && a.tipo === 'parola');

  useEffect(() => {
    let vivo = true;
    vociDi(parola.t).then(
      (s) => vivo && setSig(s),
      () => vivo && setRotto(true),
    );
    successo('parola');
    return () => {
      vivo = false;
    };
  }, [parola.t]);
  const py = lettura
    ? sillabe(lettura)
    : parola.p.length
      ? parola.p
      : sig?.intera[0]
        ? sillabe(sig.intera[0])
        : [];
  const chiave = py.join('');
  const voci = sig?.intera ?? [];
  const scelta = lettura ?? voci.find((v) => sillabe(v).join('') === chiave) ?? voci[0];
  const manda = async () => {
    try {
      const nuovo = await inviaAStudio({
        tipo: 'parola',
        zh: parola.t,
        pinyin: py.join(' '),
        glossaEn: scelta?.defs
          .filter((d) => !d.startsWith('classificatore'))
          .slice(0, 3)
          .join('; '),
        contenuto,
        riga,
        indice,
        ms,
      });
      suona(nuovo ? 'invia' : 'tocco');
      successo('inviata');
      avvisa(
        nuovo
          ? `${parola.t} è in arrivo in Hanzi Studio`
          : `${parola.t} è già in arrivo con questo contesto`,
      );
    } catch (e) {
      errore(e);
    }
  };
  return (
    <div className="pila" style={{ paddingTop: '0.4rem' }}>
      <div className="grande-parola">
        <span className="zh" lang="zh">
          {parola.t}
        </span>
        <span className="py">{py.join(' ')}</span>
        {puoParlare() && (
          <button
            className="tondo"
            style={{ marginLeft: 'auto' }}
            onClick={() => void parla(parola.t)}
            aria-label="Ascolta con la voce sintetica"
            title="Voce sintetica"
          >
            <Volume2 aria-hidden />
          </button>
        )}
      </div>
      <div className="riga avvolgi" style={{ gap: '0.3rem 1.2rem' }}>
        <Stato s={stato?.stato ?? 'nuova'} />
        {hsk.size > 0 && (
          <span className="grigio piccolo">
            {livelloParola(parola.t, hsk) > 7
              ? 'fuori dalle liste HSK'
              : nomeLivello(livelloParola(parola.t, hsk))}
          </span>
        )}
        {stato?.debole && (
          <span className="grigio piccolo">difficile per te in questo periodo</span>
        )}
      </div>
      {stato?.significato && (
        <p style={{ fontSize: '1.2rem', fontWeight: 600 }}>{stato.significato}</p>
      )}
      {voci.length > 1 && (
        <div className="scelte" role="group" aria-label="Lettura">
          {voci.map((v) => (
            <button
              key={v.key}
              className="scelta"
              aria-pressed={v === scelta}
              onClick={() => setLettura(v)}
            >
              <span className="py" style={{ color: 'inherit' }}>
                {sillabe(v).join(' ')}
              </span>
            </button>
          ))}
        </div>
      )}
      {scelta ? (
        <ol className="pila" style={{ gap: '0.25rem' }} lang="en">
          {scelta.defs.slice(0, 8).map((d, k) => (
            <li key={k} lang={d.startsWith('classificatore') ? 'it' : undefined}>
              {d}
            </li>
          ))}
        </ol>
      ) : (
        <p className="grigio" role="status">
          {rotto
            ? 'Il dizionario non è ancora sul dispositivo: aprilo una volta con la connessione.'
            : sig
              ? 'Non è nel dizionario come parola intera: guarda i singoli caratteri.'
              : 'Apro il dizionario…'}
        </p>
      )}
      {riga && (
        <div className="citazione">
          <Zh parole={riga.t} />
          {riga.it && <p className="grigio">{riga.it}</p>}
        </div>
      )}
      <button className="btn pieno largo" onClick={() => void manda()}>
        <Send aria-hidden />
        {inviata
          ? 'Manda anche questo contesto'
          : stato
            ? 'Aggiungi questo contesto in Studio'
            : 'Manda a Hanzi Studio'}
      </button>
      {stato && (
        <a className="btn vuoto largo" href={linkLemma(stato.lemmaId, ritorno ?? qui(l))}>
          <BookOpen aria-hidden />
          Apri la scheda in Hanzi Studio
        </a>
      )}
      {!intera && (
        <Link
          className="btn testo"
          to={`/parola/${encodeURIComponent(parola.t)}`}
          state={{
            da: ritorno
              ? ritorno.slice(import.meta.env.BASE_URL.length - 1)
              : l.pathname + l.search,
          }}
        >
          <ExternalLink aria-hidden />
          Dove si incontra questa parola
        </Link>
      )}
      {!!sig?.caratteri.length && (
        <div>
          <h3>Carattere per carattere</h3>
          <ul className="elenco">
            {sig.caratteri.map((x) => (
              <li key={x.c}>
                <button
                  className="voce"
                  onClick={() => {
                    setSig(null);
                    setLettura(null);
                    setParola({ t: x.c, p: x.voci[0] ? sillabe(x.voci[0]) : [] });
                  }}
                >
                  <span className="zh" lang="zh" style={{ fontSize: '1.7rem' }}>
                    {x.c}
                  </span>
                  <span className="cresce">
                    <span className="py">{x.voci.map((v) => sillabe(v).join('')).join(', ')}</span>
                    <span className="piccolo taglia1" lang="en">
                      {x.voci[0]?.defs.slice(0, 3).join('; ')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="grigio piccolo">
        I significati in inglese vengono da{' '}
        <a href="https://cc-cedict.org/" target="_blank" rel="noreferrer">
          CC-CEDICT
        </a>{' '}
        (CC BY-SA 4.0). La voce è sintetica.
      </p>
    </div>
  );
}
