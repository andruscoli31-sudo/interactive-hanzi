// Diario di immersione: minuti di cinese vero, note, contenuti finiti. Nessun punto, nessuna gara.
import { useMemo, useState } from 'react';
import { giornoLocale } from '../ponte/deposito';
import type { Giornata } from '../ponte/contratto';
import { cambiaComuni, db, ponte, useComuni } from '../dati/stato';
import { scriviNota } from '../dati/azioni';
import { useVivo } from '../app/agganci';
import { avvisa, errore } from '../app/avvisi';
import { suona } from '../audio/suoni';

const somma = (g: readonly Giornata[], k: 'minuti' | 'attivita' | 'parole') =>
  g.reduce((a, x) => a + x[k], 0);
const minutiTesto = (m: number) =>
  m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`;

function useGiorni() {
  const tutte = useVivo(() => ponte.db.giornate.toArray(), [], []);
  return useMemo(() => {
    const m = new Map<string, number>();
    for (const g of tutte)
      if (g.app === 'interactive') m.set(g.giorno, (m.get(g.giorno) ?? 0) + g.minuti);
    return { tutte, m };
  }, [tutte]);
}
/** Sette tazze che si riempiono con i minuti di cinese vero. */
export function Settimana() {
  const { m } = useGiorni();
  const { minuti: meta } = useComuni();
  const oggi = new Date();
  const giorni = Array.from(
    { length: 7 },
    (_, k) => new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 6 + k),
  );
  const oggiMin = m.get(giornoLocale(oggi)) ?? 0;
  return (
    <div className="pila">
      <div className="settimana">
        {giorni.map((d, k) => {
          const v = m.get(giornoLocale(d)) ?? 0;
          return (
            <div
              key={k}
              className={`tazza${k === 6 ? ' oggi' : ''}`}
              role="img"
              aria-label={`${d.toLocaleDateString('it-IT', { weekday: 'long' })}: ${Math.round(v)} minuti`}
            >
              <i>
                <b style={{ height: `${Math.min(100, meta ? (v / meta) * 100 : v ? 100 : 0)}%` }} />
              </i>
              {d.toLocaleDateString('it-IT', { weekday: 'short' })}
            </div>
          );
        })}
      </div>
      <p>
        {oggiMin < 0.5
          ? 'Oggi la tazza è ancora vuota.'
          : `Oggi ${minutiTesto(oggiMin)} di cinese vero${meta ? (oggiMin >= meta ? ', la tazza è piena.' : ` su ${meta}.`) : '.'}`}
      </p>
    </div>
  );
}
export function Diario() {
  const { tutte, m } = useGiorni();
  const { minuti: meta } = useComuni();
  const note = useVivo(() => db.note.orderBy('giorno').reverse().toArray(), [], []);
  const finiti = useVivo(() => db.progressi.filter((p) => p.finito).count(), [], 0);
  const [nota, setNota] = useState('');
  const [mese, setMese] = useState(0);
  const oggi = new Date();
  const primo = new Date(oggi.getFullYear(), oggi.getMonth() - mese, 1);
  const quanti = new Date(primo.getFullYear(), primo.getMonth() + 1, 0).getDate();
  const vuoti = (primo.getDay() + 6) % 7;
  const mia = tutte.filter((g) => g.app === 'interactive');
  const studio = tutte.filter((g) => g.app === 'studio' && g.giorno === giornoLocale(oggi));
  return (
    <div className="pagina" style={{ maxWidth: '44rem' }}>
      <header className="testata">
        <h1>Diario</h1>
      </header>
      <div className="blocco">
        <Settimana />
        {studio.length > 0 && (
          <p className="grigio">
            In Hanzi Studio oggi: {somma(studio, 'attivita')} ripassi
            {somma(studio, 'parole') ? ` e ${somma(studio, 'parole')} parole nuove` : ''}.
          </p>
        )}
      </div>
      <div className="blocco numeri">
        <p>
          <b>{minutiTesto(somma(mia, 'minuti'))}</b>di cinese vero in tutto
        </p>
        <p>
          <b>{finiti}</b>contenuti finiti
        </p>
        <p>
          <b>{somma(mia, 'parole')}</b>parole e frasi mandate a Studio
        </p>
      </div>
      <section className="blocco pila">
        <h2>Obiettivo del giorno</h2>
        <label className="campo">
          <span>{meta ? `${meta} minuti, uguale nelle due app` : 'Nessun obiettivo'}</span>
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={meta}
            onChange={(e) => cambiaComuni({ minuti: Number(e.target.value) })}
          />
        </label>
      </section>
      <section className="blocco pila">
        <div className="riga">
          <h2 style={{ flex: 1 }}>
            {primo.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}
          </h2>
          <button className="btn testo" onClick={() => setMese(mese + 1)}>
            Prima
          </button>
          <button className="btn testo" disabled={!mese} onClick={() => setMese(mese - 1)}>
            Dopo
          </button>
        </div>
        <div className="mese">
          {Array.from({ length: vuoti }, (_, k) => (
            <span key={`v${k}`} aria-hidden />
          ))}
          {Array.from({ length: quanti }, (_, k) => {
            const v =
              m.get(giornoLocale(new Date(primo.getFullYear(), primo.getMonth(), k + 1))) ?? 0;
            return (
              <span
                key={k}
                className={v >= Math.max(1, meta) ? 'f2' : v >= 1 ? 'f1' : ''}
                title={v ? minutiTesto(v) : undefined}
              >
                {k + 1}
                {v >= 1 && <em className="solo-voce">{minutiTesto(v)}</em>}
              </span>
            );
          })}
        </div>
        <p className="grigio piccolo">
          Cerchio vuoto: qualche minuto. Cerchio pieno: obiettivo raggiunto.
        </p>
      </section>
      <section className="blocco pila">
        <h2>Appunti</h2>
        <form
          className="pila"
          onSubmit={(e) => (
            e.preventDefault(),
            void scriviNota(nota).then(() => (setNota(''), suona('salva')), errore)
          )}
        >
          <label className="campo">
            <span>Che cosa hai capito oggi che ieri non capivi?</span>
            <textarea
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              style={{ minHeight: '6rem' }}
            />
          </label>
          <button className="btn giada" disabled={!nota.trim()}>
            Scrivi nel diario
          </button>
        </form>
        <ul className="elenco">
          {note.map((n) => (
            <li key={n.id} className="voce" style={{ alignItems: 'flex-start' }}>
              <span className="cresce">
                <span className="grigio piccolo">
                  {new Date(`${n.giorno}T12:00`).toLocaleDateString('it-IT', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
                <span style={{ display: 'block', whiteSpace: 'pre-wrap' }}>{n.testo}</span>
              </span>
              <button
                className="btn testo"
                onClick={() =>
                  void db.note
                    .delete(n.id)
                    .then(
                      () =>
                        avvisa('Appunto tolto', {
                          nome: 'Annulla',
                          fai: () => void db.note.put(n),
                        }),
                      errore,
                    )
                }
              >
                Togli
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
