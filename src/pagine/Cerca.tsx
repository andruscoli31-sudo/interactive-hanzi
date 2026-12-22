// Cerca: parole nel dizionario, lemmi di Studio, contenuti, salvati e, se attiva, YouTube.
import { BookOpen, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sillabe } from '../core/dizionario';
import type { Voce } from '../core/dizionario';
import { plain } from '../core/pinyin';
import { nudo } from '../dati/azioni';
import { catalogo } from '../dati/catalogo';
import { db, useDeposito } from '../dati/stato';
import type { Contenuto } from '../dati/tipi';
import { linkLemma } from '../ponte/contratto';
import { useStati, useVivo } from '../app/agganci';
import { errore } from '../app/avvisi';
import { cercaNelDizionario } from '../app/lessico';
import { cercaYoutube, RicercaSpenta } from '../app/youtube';
import { Portata } from '../componenti/elenchi';

export function Cerca() {
  const [q, setQ] = useSearchParams();
  const t = (q.get('q') ?? '').trim();
  const d = useDeferredValue(t);
  const [voci, setVoci] = useState<Voce[]>([]);
  const [yt, setYt] = useState<{ q: string; c: Contenuto[] | null; spenta?: string } | null>(null);
  const stati = useStati();
  const cat = useDeposito(catalogo);
  const salvati = useVivo(() => db.salvati.toArray(), [], []);
  useEffect(() => {
    if (!d) return;
    let vivo = true;
    const s = setTimeout(
      () =>
        void cercaNelDizionario(d).then(
          (v) => vivo && setVoci(v),
          () => vivo && setVoci([]),
        ),
      150,
    );
    return () => {
      vivo = false;
      clearTimeout(s);
    };
  }, [d]);
  const contenuti = useMemo(() => {
    if (!d) return [];
    const b = d.toLowerCase();
    const p = plain(d);
    const ids = new Set<string>();
    return [...salvati.map((s) => s.contenuto), ...cat.mie, ...cat.letture, ...cat.voci]
      .filter((c) => {
        const ok =
          nudo(c.titolo).toLowerCase().includes(b) ||
          nudo(c.estratto).includes(d) ||
          c.editore.toLowerCase().includes(b) ||
          (c.titoloIt ?? '').toLowerCase().includes(b) ||
          (p.length > 3 && plain(c.titolo.flatMap((x) => x.p).join('')).includes(p));
        return ok && !ids.has(c.id) && !!ids.add(c.id);
      })
      .slice(0, 24);
  }, [d, cat, salvati]);
  const lemmi = useMemo(() => {
    if (!d) return [];
    const p = plain(d);
    return [...stati.values()]
      .filter(
        (s) =>
          s.zh.includes(d) ||
          s.significato.toLowerCase().includes(d.toLowerCase()) ||
          (p.length > 1 && plain(s.pinyin) === p),
      )
      .slice(0, 8);
  }, [d, stati]);
  return (
    <div className="pagina">
      <header className="testata">
        <h1>Cerca</h1>
      </header>
      <div className="blocco" style={{ marginBottom: '1.5rem' }}>
        <input
          type="search"
          autoFocus
          value={q.get('q') ?? ''}
          onChange={(e) => setQ(e.target.value ? { q: e.target.value } : {}, { replace: true })}
          placeholder="火锅, huoguo, hotpot, 李子柒"
          aria-label="Cerca parole e contenuti"
        />
      </div>
      {!t && (
        <p className="blocco grigio">
          Scrivi in cinese, in pinyin anche senza toni, oppure il nome di un canale. I significati
          del dizionario sono in inglese; le tue schede di Studio si trovano anche in italiano.
        </p>
      )}
      {t && t === d && !lemmi.length && !voci.length && !contenuti.length && (
        <p className="blocco">
          Non trovo «{t}» né nel dizionario né tra i contenuti. Prova con meno lettere, o in cinese.
        </p>
      )}
      {t && lemmi.length > 0 && (
        <section className="blocco">
          <h2>In Hanzi Studio</h2>
          <ul className="elenco">
            {lemmi.map((s) => (
              <li key={s.lemmaId} className="riga">
                <Link className="voce" to={`/parola/${encodeURIComponent(s.zh)}`}>
                  <span className="titolo-zh" lang="zh" style={{ fontSize: '1.5rem' }}>
                    {s.zh}
                  </span>
                  <span className="cresce">
                    <span className="py">{s.pinyin}</span>
                    <span style={{ display: 'block' }}>{s.significato}</span>
                  </span>
                </Link>
                <a
                  className="tondo"
                  href={linkLemma(
                    s.lemmaId,
                    `${import.meta.env.BASE_URL}cerca?q=${encodeURIComponent(t)}`,
                  )}
                  aria-label={`Scheda di ${s.zh} in Studio`}
                >
                  <BookOpen aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {t && voci.length > 0 && (
        <section className="blocco">
          <h2>Dizionario</h2>
          <ul className="elenco">
            {voci.slice(0, 12).map((v) => (
              <li key={v.word + v.key}>
                <Link className="voce" to={`/parola/${encodeURIComponent(v.word)}`}>
                  <span className="titolo-zh" lang="zh" style={{ fontSize: '1.5rem' }}>
                    {v.word}
                  </span>
                  <span className="cresce">
                    <span className="py">{sillabe(v).join(' ')}</span>
                    <span className="piccolo taglia1" lang="en">
                      {v.defs.join('; ')}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {contenuti.length > 0 && (
        <section style={{ marginBottom: 'var(--aria)' }}>
          <div className="blocco" style={{ marginBottom: 0 }}>
            <h2>Contenuti</h2>
          </div>
          <ul className="menu">
            {contenuti.map((c) => (
              <li key={c.id}>
                <Portata c={c} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {t && (
        <section style={{ marginBottom: 'var(--aria)' }}>
          <div className="blocco pila" style={{ marginBottom: 0 }}>
            <h2>YouTube</h2>
            {yt?.q === t && yt.spenta ? (
              <>
                <p>{yt.spenta} Intanto cercalo su YouTube e poi incolla il link con «Aggiungi».</p>
                <a
                  className="btn vuoto"
                  href={`https://www.youtube.com/results?search_query=${encodeURIComponent(t)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Apri la ricerca su YouTube
                </a>
                <Link className="btn giada" to="/aggiungi">
                  Aggiungi un link
                </Link>
              </>
            ) : yt?.q === t && yt.c?.length ? null : (
              <button
                className="btn giada"
                disabled={yt?.q === t && yt.c === null}
                onClick={() => {
                  setYt({ q: t, c: null });
                  cercaYoutube(t).then(
                    (c) => setYt({ q: t, c }),
                    (e) => {
                      if (e instanceof RicercaSpenta) setYt({ q: t, c: [], spenta: e.message });
                      else {
                        setYt(null);
                        errore(e);
                      }
                    },
                  );
                }}
              >
                <Search aria-hidden />
                {yt?.q === t && yt.c === null ? 'Cerco…' : `Cerca «${t}» su YouTube`}
              </button>
            )}
          </div>
          {yt?.q === t && !!yt.c?.length && (
            <ul className="menu">
              {yt.c.map((c) => (
                <li key={c.id}>
                  <Portata c={c} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
