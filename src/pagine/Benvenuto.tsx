// Primo avvio guidato: account, livello, interessi, contenuti, aspetto. Si può saltare e rifare.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { cambia, cambiaComuni, useDeposito, useComuni, useImpostazioni } from '../dati/stato';
import { TIPI } from '../dati/tipi';
import type { Tipo } from '../dati/tipi';
import { sessione } from '../app/accesso';
import { suona } from '../audio/suoni';
import { Account } from '../componenti/Account';
import { Interruttore, Scelte } from '../componenti/base';
import { Campione, LIVELLI, ScegliColore, ScegliInteressi } from './Io';

export function Benvenuto() {
  const [k, setK] = useState(0);
  const i = useImpostazioni();
  const c = useComuni();
  const s = useDeposito(sessione);
  const DESCR: Record<number, string> = {
    1: 'Saluti e parole di tutti i giorni.',
    2: 'Frasi semplici su di te e sulla giornata.',
    3: 'Te la cavi nelle situazioni comuni.',
    4: 'Segui discorsi su argomenti familiari.',
    5: 'Leggi articoli con qualche aiuto.',
    6: 'Capisci quasi tutto quello che ti interessa.',
    7: 'Leggi e ascolti senza rete di sicurezza.',
  };
  const passi: { t: string; c: ReactNode }[] = [
    {
      t: 'Accomodati',
      c: (
        <>
          <div className="luna" aria-hidden>
            <span className="zh" lang="zh">
              茶
            </span>
          </div>
          <h1 tabIndex={-1}>La casa del tè del cinese vero</h1>
          <p>
            Video, musica, notizie e storie cinesi, con ogni parola a portata di dito. Quello che
            impari qui finisce in Hanzi Studio, e quello che studi là lo ritrovi qui.
          </p>
        </>
      ),
    },
    {
      t: 'Account',
      c: (
        <>
          <h1 tabIndex={-1}>{s ? 'Sei già dentro' : 'Vuoi entrare?'}</h1>
          <Account />
        </>
      ),
    },
    {
      t: 'Livello',
      c: (
        <>
          <h1 tabIndex={-1}>A che punto sei?</h1>
          <Scelte
            nome="Livello"
            valori={LIVELLI}
            valore={Math.min(7, i.livello)}
            cambia={(v) => cambia({ livello: v })}
          />
          <p>{DESCR[Math.min(7, i.livello)]}</p>
          <p className="grigio">
            Se non lo sai, scegli quello più basso che ti sembra giusto: lo cambi quando vuoi.
          </p>
        </>
      ),
    },
    {
      t: 'Interessi',
      c: (
        <>
          <h1 tabIndex={-1}>Che cosa ti piace?</h1>
          <ScegliInteressi />
        </>
      ),
    },
    {
      t: 'Contenuti',
      c: (
        <>
          <h1 tabIndex={-1}>Che cosa vuoi trovare?</h1>
          <div>
            {(['video', 'musica', 'podcast', 'notizie', 'blog', 'lettura', 'poesia'] as Tipo[]).map(
              (t) => (
                <Interruttore
                  key={t}
                  nome={TIPI[t]}
                  acceso={i.tipi.includes(t)}
                  cambia={(v) =>
                    cambia({ tipi: v ? [...i.tipi, t] : i.tipi.filter((x) => x !== t) })
                  }
                />
              ),
            )}
          </div>
        </>
      ),
    },
    {
      t: 'Aspetto',
      c: (
        <>
          <h1 tabIndex={-1}>Fai tua la stanza</h1>
          <Campione />
          <ScegliColore />
          <Scelte
            nome="Tema"
            valori={[
              ['system', 'Come il telefono'],
              ['light', 'Giorno'],
              ['dark', 'Sera'],
            ]}
            valore={c.tema}
            cambia={(v) => cambiaComuni({ tema: v })}
          />
          <Interruttore
            nome="Pinyin sui testi"
            acceso={c.pinyin}
            cambia={(v) => cambiaComuni({ pinyin: v })}
          />
          <Interruttore
            nome="Suoni"
            acceso={i.suoni}
            cambia={(v) => (cambia({ suoni: v }), v && suona('salva'))}
          />
        </>
      ),
    },
  ];
  const ultimo = k === passi.length - 1;
  const va = (n: number) => {
    suona('tocco');
    setK(n);
    scrollTo(0, 0);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.benvenuto h1')?.focus());
  };
  return (
    <main className="benvenuto">
      <div className="riga" style={{ justifyContent: 'space-between' }}>
        <span className="grigio piccolo">
          {k ? `${passi[k].t}, ${k + 1} di ${passi.length}` : ''}
        </span>
        <button className="btn testo" onClick={() => cambia({ tutorial: 'fatto' })}>
          Salta
        </button>
      </div>
      <div className="centro">{passi[k].c}</div>
      <div className="riga">
        {k > 0 && (
          <button className="btn vuoto" onClick={() => va(k - 1)}>
            Indietro
          </button>
        )}
        <button
          className="btn pieno"
          style={{ flex: 1 }}
          onClick={() => (ultimo ? (suona('apri'), cambia({ tutorial: 'percorso' })) : va(k + 1))}
        >
          {k === 0
            ? 'Entra'
            : ultimo
              ? 'Fammi fare un giro'
              : k === 1 && !s
                ? 'Avanti senza account'
                : 'Avanti'}
        </button>
      </div>
    </main>
  );
}
