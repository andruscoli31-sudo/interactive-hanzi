// Una parola nel mondo reale: dove l'ho incontrata e quali contenuti la contengono adesso.
import { ArrowLeft, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { orario } from '../core/sottotitoli';
import { nudo } from '../dati/azioni';
import { catalogo, testoApp } from '../dati/catalogo';
import { db, ponte, useDeposito } from '../dati/stato';
import type { Contenuto, Riga } from '../dati/tipi';
import { ritornoValido } from '../ponte/contratto';
import { useVivo } from '../app/agganci';
import { CorpoParola, qui } from '../componenti/SchedaParola';
import { Portata, VaiA } from '../componenti/elenchi';

export function ParolaPagina() {
  const { zh = '' } = useParams();
  const [q] = useSearchParams();
  const vai = useNavigate();
  const l = useLocation();
  const cat = useDeposito(catalogo);
  const da = ritornoValido(q.get('da'));
  const [n, setN] = useState(8);
  const incontri = useVivo(() => ponte.incontri(zh), [zh], []);
  const miei = useVivo(() => db.testi.toArray(), [], []);
  const salvati = useVivo(() => db.salvati.toArray(), [], []);
  // Frasi intere che contengono la parola: letture dell'app e testi aggiunti dall'utente.
  const frasi = useMemo(() => {
    const out: { c: Contenuto; r: Riga; k: number }[] = [];
    const cerca = (c: Contenuto, righe: readonly Riga[]) => {
      const k = righe.findIndex((r) => r.t.some((p) => p.t === zh));
      const j = k >= 0 ? k : righe.findIndex((r) => nudo(r.t).includes(zh));
      if (j >= 0) out.push({ c, r: righe[j], k: j });
    };
    for (const s of salvati) {
      const t = miei.find((x) => x.id === s.id);
      if (t) cerca(s.contenuto, t.righe);
    }
    for (const c of cat.letture) cerca(c, testoApp(c.id)?.righe ?? []);
    return out;
  }, [zh, miei, salvati, cat.letture]);
  const titoli = useMemo(() => {
    const parola =
      [...zh].length === 1
        ? (c: Contenuto) => [...c.titolo, ...c.estratto].some((p) => p.t === zh || p.t.includes(zh))
        : (c: Contenuto) => nudo(c.titolo).includes(zh) || nudo(c.estratto).includes(zh);
    return [...cat.mie, ...cat.voci].filter(parola);
  }, [zh, cat]);
  return (
    <div className="pagina">
      <header className="testata" style={{ paddingLeft: '0.5rem' }}>
        <button
          className="tondo"
          onClick={() =>
            da ? location.assign(da) : (l.state as { da?: string } | null)?.da ? vai(-1) : vai('/')
          }
          aria-label={da?.startsWith('/hanzi-studio/') ? 'Torna a Hanzi Studio' : 'Indietro'}
        >
          <ArrowLeft aria-hidden />
        </button>
        <h1 style={{ fontSize: '1.45rem' }}>
          {da?.startsWith('/hanzi-studio/') ? 'Torna a Studio' : 'Nel mondo reale'}
        </h1>
      </header>
      <div className="blocco">
        <CorpoParola key={zh} parola={{ t: zh, p: [] }} intera ritorno={qui(l)} />
      </div>
      {incontri.length > 0 && (
        <section className="blocco">
          <h2>Dove l’hai incontrata</h2>
          <ul className="elenco">
            {incontri.map((a) => (
              <li key={a.id}>
                <Link
                  className="voce"
                  to={
                    a.fonte.contenutoId
                      ? `/leggi/${encodeURIComponent(a.fonte.contenutoId)}?${new URLSearchParams({ ...(a.fonte.ms !== null ? { ms: String(a.fonte.ms) } : {}), ...(a.fonte.riga !== null ? { riga: String(a.fonte.riga) } : {}) })}`
                      : '/raccolte?vedi=inviate'
                  }
                  state={{ da: l.pathname }}
                >
                  <span className="cresce">
                    {a.frase && (
                      <span className="titolo-zh" lang="zh" style={{ fontSize: '1.2rem' }}>
                        {a.frase}
                      </span>
                    )}
                    <span className="grigio piccolo" style={{ display: 'block' }}>
                      {[
                        a.fonte.titolo,
                        a.fonte.editore,
                        a.fonte.ms !== null ? `al minuto ${orario(a.fonte.ms)}` : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {frasi.length > 0 && (
        <section className="blocco">
          <h2>In una frase intera</h2>
          <ul className="elenco">
            {frasi.slice(0, 6).map(({ c, r, k }) => (
              <li key={c.id}>
                <VaiA c={c} className="voce" punto={{ riga: k, ms: r.da }}>
                  <span className="cresce">
                    <span className="titolo-zh" lang="zh" style={{ fontSize: '1.2rem' }}>
                      {nudo(r.t)}
                    </span>
                    {r.it && <span style={{ display: 'block' }}>{r.it}</span>}
                    <span className="grigio piccolo">{nudo(c.titolo)}</span>
                  </span>
                </VaiA>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section style={{ marginBottom: 'var(--aria)' }}>
        <div className="blocco" style={{ marginBottom: '0.5rem' }}>
          <h2>Nuovi contenuti con {zh}</h2>
        </div>
        {titoli.length ? (
          <ul className="menu">
            {titoli.slice(0, n).map((c) => (
              <li key={c.id}>
                <Portata c={c} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="blocco grigio" style={{ marginBottom: '1rem' }}>
            In questo momento nessun titolo del catalogo la contiene.
          </p>
        )}
        <div className="blocco riga avvolgi">
          {n < titoli.length && (
            <button className="btn vuoto" onClick={() => setN(n + 10)}>
              Mostra altri
            </button>
          )}
          <a
            className="btn vuoto"
            href={`https://www.youtube.com/results?search_query=${encodeURIComponent(zh)}`}
            target="_blank"
            rel="noreferrer"
          >
            <Search aria-hidden />
            Cerca su YouTube
          </a>
          <a
            className="btn vuoto"
            href={`https://zh.wikipedia.org/zh-cn/${encodeURIComponent(zh)}`}
            target="_blank"
            rel="noreferrer"
          >
            Wikipedia
          </a>
        </div>
      </section>
    </div>
  );
}
