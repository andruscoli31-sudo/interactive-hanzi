// Dettato e ripetizione ad alta voce (shadowing) sulle righe del testo. Le registrazioni restano solo su questo dispositivo.
import { ChevronLeft, ChevronRight, Mic, Play, Square, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { confronta } from '../core/dettato';
import { nudo } from '../dati/azioni';
import { db, impostazioni } from '../dati/stato';
import type { Contenuto, Riga } from '../dati/tipi';
import { avvisa } from '../app/avvisi';
import { suona } from '../audio/suoni';
import * as P from '../audio/player';
import { Foglio, Scelte, Zh } from './base';
import { useVivo } from '../app/agganci';

export function Esercizi({
  c,
  righe,
  da,
  chiudi,
}: {
  c: Contenuto;
  righe: readonly Riga[];
  da: number;
  chiudi: () => void;
}) {
  const [modo, setModo] = useState<'dettato' | 'voce'>('dettato');
  const [k, setK] = useState(da);
  const r = righe[k];
  const reale = P.player.get().motore !== 'voce' && r.da !== undefined;
  const muovi = (d: number) => {
    P.pausa();
    setK((x) => Math.min(righe.length - 1, Math.max(0, x + d)));
  };
  useEffect(() => () => P.pausa(), []);
  return (
    <Foglio titolo="Esercitati" chiudi={chiudi} centrato>
      <div className="pila">
        <Scelte
          nome="Esercizio"
          valori={[
            ['dettato', 'Dettato'],
            ['voce', 'Ripeti ad alta voce'],
          ]}
          valore={modo}
          cambia={setModo}
        />
        <div className="riga">
          <button
            className="tondo"
            onClick={() => muovi(-1)}
            disabled={k === 0}
            aria-label="Frase precedente"
          >
            <ChevronLeft aria-hidden />
          </button>
          <span className="grigio piccolo" style={{ flex: 1, textAlign: 'center' }}>
            Frase {k + 1} di {righe.length}, {reale ? 'audio originale' : 'voce sintetica'}
          </span>
          <button
            className="tondo"
            onClick={() => muovi(1)}
            disabled={k === righe.length - 1}
            aria-label="Frase successiva"
          >
            <ChevronRight aria-hidden />
          </button>
        </div>
        {modo === 'dettato' ? (
          <Dettato key={k} r={r} k={k} avanti={() => muovi(1)} />
        ) : (
          <Ripeti key={k} c={c} r={r} k={k} />
        )}
        <p className="grigio piccolo">
          Questi esercizi allenano l’orecchio e la voce: non cambiano i ripassi di Hanzi Studio.
        </p>
      </div>
    </Foglio>
  );
}
function Dettato({ r, k, avanti }: { r: Riga; k: number; avanti: () => void }) {
  const [t, setT] = useState('');
  const [esito, setEsito] = useState<ReturnType<typeof confronta> | null>(null);
  return (
    <form
      className="pila"
      onSubmit={(e) => {
        e.preventDefault();
        if (esito) return avanti();
        const x = confronta(nudo(r.t), t);
        setEsito(x);
        suona(x.percento === 100 ? 'traguardo' : x.percento >= 70 ? 'giusto' : 'sbagliato');
      }}
    >
      <button type="button" className="btn giada largo" onClick={() => P.soloRiga(k)}>
        <Volume2 aria-hidden />
        Ascolta la frase
      </button>
      <label className="campo">
        <span>Scrivi quello che senti</span>
        <input
          type="text"
          lang="zh"
          value={t}
          onChange={(e) => setT(e.target.value)}
          autoComplete="off"
          readOnly={!!esito}
          style={{ fontSize: '1.4rem', fontFamily: 'var(--zh)' }}
        />
      </label>
      {esito && (
        <div role="status" className="pila">
          <p>
            {esito.percento === 100
              ? 'Perfetto, ogni carattere al suo posto.'
              : `Giusto al ${esito.percento}%`}
          </p>
          <p className="zh" lang="zh" style={{ fontSize: '1.6rem' }}>
            {esito.segni.map((s, j) =>
              s.esito === 'giusto' ? (
                <span key={j}>{s.c}</span>
              ) : s.esito === 'mancante' ? (
                <u key={j} className="errore" title="mancava">
                  {s.c}
                </u>
              ) : (
                <s key={j} className="grigio" title="di troppo">
                  {s.c}
                </s>
              ),
            )}
          </p>
          {esito.percento < 100 && (
            <p className="grigio piccolo">
              Sottolineati i caratteri che mancavano, barrati quelli di troppo.
            </p>
          )}
          <Zh parole={r.t} tuttoPinyin />
          {r.it && <p className="grigio">{r.it}</p>}
        </div>
      )}
      <button className="btn pieno largo" disabled={!esito && !t.trim()}>
        {esito ? 'Prossima frase' : 'Controlla'}
      </button>
    </form>
  );
}
function Ripeti({ c, r, k }: { c: Contenuto; r: Riga; k: number }) {
  const id = `${c.id}:${k}`;
  const salvata = useVivo(() => db.registrazioni.get(id), [id], undefined);
  const [registra, setRegistra] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const ferma = () => rec.current?.state === 'recording' && rec.current.stop();
  useEffect(() => () => void ferma(), []);
  const avvia = async () => {
    try {
      const flusso = await navigator.mediaDevices.getUserMedia({ audio: true });
      const m = new MediaRecorder(flusso);
      const pezzi: Blob[] = [];
      m.ondataavailable = (e) => pezzi.push(e.data);
      m.onstop = () => {
        flusso.getTracks().forEach((t) => t.stop());
        setRegistra(false);
        void db.registrazioni
          .put({ id, audio: new Blob(pezzi, { type: m.mimeType }), il: new Date().toISOString() })
          .then(async () => {
            // Bastano le ultime 60: il resto si cancella per non occupare spazio.
            const vecchie = await db.registrazioni.orderBy('il').reverse().offset(60).primaryKeys();
            await db.registrazioni.bulkDelete(vecchie);
          });
      };
      rec.current = m;
      m.start();
      setRegistra(true);
      const durata = r.a !== undefined && r.da !== undefined ? r.a - r.da : nudo(r.t).length * 350;
      setTimeout(
        () => m.state === 'recording' && m.stop(),
        Math.max(2500, durata * impostazioni.get().pausa + 1500),
      );
    } catch {
      avvisa('Per registrare serve il permesso del microfono.');
    }
  };
  const riascolta = () => {
    if (!salvata) return;
    const u = URL.createObjectURL(salvata.audio);
    const a = new Audio(u);
    a.volume = impostazioni.get().volVoce / 100;
    a.onended = () => URL.revokeObjectURL(u);
    void a.play();
  };
  return (
    <div className="pila">
      <div className="citazione">
        <Zh parole={r.t} />
        {r.it && <p className="grigio">{r.it}</p>}
      </div>
      <button
        className="btn giada largo"
        onClick={() => P.soloRiga(k, 1, () => void avvia())}
        disabled={registra}
      >
        <Volume2 aria-hidden />
        Ascolta, poi ripeti
      </button>
      <button
        className={`btn largo ${registra ? 'pieno' : 'vuoto'}`}
        onClick={() => (registra ? ferma() : void avvia())}
      >
        {registra ? <Square aria-hidden /> : <Mic aria-hidden />}
        {registra ? 'Ferma la registrazione' : 'Registra la tua voce'}
      </button>
      {salvata && !registra && (
        <button className="btn vuoto largo" onClick={riascolta}>
          <Play aria-hidden />
          Riascoltati
        </button>
      )}
      <p className="grigio piccolo">La registrazione resta solo su questo dispositivo.</p>
    </div>
  );
}
