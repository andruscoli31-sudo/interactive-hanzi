// Scopri: tutto il catalogo con filtri, le letture dell'app e la libreria di collegamenti.
import { ExternalLink, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { nomeLivello } from '../core/livello';
import { catalogo } from '../dati/catalogo';
import { useDeposito } from '../dati/stato';
import { TEMI, TIPI } from '../dati/tipi';
import type { Contenuto, Tipo } from '../dati/tipi';
import { useContesto } from '../app/agganci';
import { valuta } from '../core/consigli';
import { Dritta, Scelte } from '../componenti/base';
import { Dorso, Pezzo } from '../componenti/elenchi';
import { useVisibili } from './Sala';

export function Scopri() {
  const [q, setQ] = useSearchParams();
  const tipo = (q.get('tipo') ?? '') as Tipo | '';
  const tema = q.get('tema') ?? '';
  const fonte = q.get('fonte') ?? '';
  const ordine = q.get('ordine') ?? 'nuovi';
  const livello = Number(q.get('livello') ?? 0);
  const cat = useDeposito(catalogo);
  const visibili = useVisibili();
  const x = useContesto();
  const [n, setN] = useState(29);
  const metti = (k: string, v: string) => {
    const p = new URLSearchParams(q);
    if (v) p.set(k, v);
    else p.delete(k);
    setQ(p, { replace: true });
    setN(29);
  };
  const lista = useMemo(() => {
    const f = visibili.filter(
      (c) =>
        !c.fonteId.startsWith('app-') &&
        (!tipo || c.tipo === tipo) &&
        (!tema || c.tema === tema) &&
        (!fonte || c.fonteId === fonte) &&
        (!livello || c.livello === livello || (livello === 7 && c.livello > 7)),
    );
    if (ordine === 'per-me')
      return f
        .map((c) => valuta(c, x))
        .sort((a, b) => b.punti - a.punti)
        .map((r) => r.c);
    if (ordine === 'facili')
      return f
        .map((c) => valuta(c, x))
        .sort((a, b) => b.percento - a.percento || b.c.quando.localeCompare(a.c.quando))
        .map((r) => r.c);
    return mescola(f.sort((a, b) => b.quando.localeCompare(a.quando)));
  }, [visibili, tipo, tema, fonte, livello, ordine, x]);
  const temi = useMemo(
    () =>
      [...new Set(visibili.filter((c) => !tipo || c.tipo === tipo).map((c) => c.tema))].filter(
        (t) => TEMI[t],
      ),
    [visibili, tipo],
  );
  const f = cat.fonti.get(fonte);
  const tipi: Tipo[] = ['video', 'musica', 'podcast', 'notizie', 'blog'];
  return (
    <div className="pagina">
      <header className="testata">
        <h1>Scopri</h1>
        <Link className="tondo" to="/cerca" aria-label="Cerca">
          <Search aria-hidden />
        </Link>
        <Link className="tondo" to="/aggiungi" aria-label="Aggiungi un link o un testo">
          <Plus aria-hidden />
        </Link>
      </header>
      <Dritta id="scopri">
        Qui arrivano ogni poche ore le novità di oltre duecento fonti. «Per me» mette davanti quello
        che contiene le tue parole.
      </Dritta>
      <div className="blocco pila" style={{ marginBottom: '1.4rem' }}>
        <Scelte
          nome="Tipo"
          scorre
          valori={[['', 'Tutto'], ...tipi.map((t) => [t, TIPI[t]] as const)]}
          valore={tipo}
          cambia={(v) => metti('tipo', v)}
        />
        <div className="riga">
          <select
            aria-label="Argomento"
            value={tema}
            onChange={(e) => metti('tema', e.target.value)}
          >
            <option value="">Argomento</option>
            {temi.map((t) => (
              <option key={t} value={t}>
                {TEMI[t]}
              </option>
            ))}
          </select>
          <select
            aria-label="Livello"
            value={livello}
            onChange={(e) => metti('livello', e.target.value === '0' ? '' : e.target.value)}
          >
            <option value={0}>Livello</option>
            {[1, 2, 3, 4, 5, 6, 7].map((l) => (
              <option key={l} value={l}>
                {nomeLivello(l)}
              </option>
            ))}
          </select>
          <select
            aria-label="Ordine"
            value={ordine}
            onChange={(e) => metti('ordine', e.target.value === 'nuovi' ? '' : e.target.value)}
          >
            <option value="nuovi">Recenti</option>
            <option value="per-me">Per me</option>
            <option value="facili">Più facili</option>
          </select>
        </div>
        {f && (
          <div className="riga">
            <p style={{ flex: 1 }}>
              <b>{f.nome}</b>
              <span className="grigio piccolo" style={{ display: 'block' }}>
                {[f.orientamento, f.livello].filter(Boolean).join(', ')}
              </span>
            </p>
            <a className="btn testo" href={f.sito} target="_blank" rel="noreferrer">
              Sito
            </a>
            <button className="btn testo" onClick={() => metti('fonte', '')}>
              Tutte le fonti
            </button>
          </div>
        )}
      </div>
      {!cat.pronto ? (
        <p className="vuoto grigio" role="status">
          Apparecchio…
        </p>
      ) : lista.length ? (
        <>
          <div className="griglia">
            {lista.slice(0, n).map((c) => (
              <Pezzo key={c.id} c={c} />
            ))}
          </div>
          {n < lista.length && <Altri vedi={() => setN((y) => y + 28)} />}
        </>
      ) : (
        <div className="vuoto">
          <span className="segno" lang="zh">
            空
          </span>
          <p>{cat.errore ?? 'Con questi filtri non c’è nulla. Togline uno.'}</p>
          <button className="btn vuoto" onClick={() => setQ({}, { replace: true })}>
            Togli i filtri
          </button>
        </div>
      )}
      <div className="blocco" style={{ marginTop: '2.5rem' }}>
        <Link className="btn vuoto largo" to="/libreria">
          Quasi 700 altri posti dove trovare cinese
        </Link>
      </div>
    </div>
  );
}
/** Alterna le fonti, così chi pubblica molto non riempie la pagina. */
export function mescola(l: Contenuto[]): Contenuto[] {
  const out: Contenuto[] = [];
  const attesa = [...l];
  while (attesa.length) {
    const ultime = out.slice(-4).map((c) => c.fonteId);
    const k = attesa.slice(0, 40).findIndex((c) => !ultime.includes(c.fonteId));
    out.push(...attesa.splice(Math.max(0, k), 1));
  }
  return out;
}
function Altri({ vedi }: { vedi: () => void }) {
  const [el, setEl] = useState<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const o = new IntersectionObserver((e) => e[0].isIntersecting && vedi(), {
      rootMargin: '800px',
    });
    o.observe(el);
    return () => o.disconnect();
  }, [el, vedi]);
  return (
    <div className="vuoto">
      <button ref={setEl} className="btn vuoto" onClick={vedi}>
        Mostra altri
      </button>
    </div>
  );
}

const GRUPPI: [Tipo, string, string][] = [
  [
    'lettura',
    'Letture graduate',
    'Storie brevi dal livello 1 al 6, con la traduzione riga per riga.',
  ],
  ['chengyu', 'Chengyu, i modi di dire', 'Quattro caratteri e la storia da cui vengono.'],
  ['poesia', 'Poesia antica', 'Versi che ogni studente cinese sa a memoria.'],
  ['classico', 'Classici', 'Brani celebri, da Confucio a Lu Xun.'],
];
export function Letture() {
  const { letture, pronto } = useDeposito(catalogo);
  const x = useContesto();
  return (
    <div className="pagina">
      <header className="testata">
        <h1>Letture</h1>
        <Link className="tondo" to="/aggiungi" aria-label="Aggiungi un testo tuo">
          <Plus aria-hidden />
        </Link>
      </header>
      <Dritta id="letture">
        Tutte le letture funzionano anche senza rete. La voce che le legge è sintetica.
      </Dritta>
      {!pronto && <p className="vuoto grigio">Apparecchio…</p>}
      {GRUPPI.map(([t, nome, aiuto]) => (
        <section key={t} style={{ marginBottom: 'var(--aria)' }}>
          <div className="blocco" style={{ marginBottom: '0.9rem' }}>
            <h2>{nome}</h2>
            <p className="grigio">{aiuto}</p>
          </div>
          <div className="striscia dorsi">
            {letture
              .filter((c) => c.tipo === t)
              .sort((a, b) => a.livello - b.livello)
              .map((c) => (
                <Dorso
                  key={c.id}
                  c={c}
                  note={
                    x.progressi.get(c.id)?.finito
                      ? 'già letta'
                      : t === 'poesia' || t === 'classico'
                        ? c.editore
                        : nomeLivello(c.livello)
                  }
                />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

interface Voce {
  n: string;
  u: string;
  c: string;
  l: string;
  p: string;
  s: boolean;
  k: boolean;
  f: boolean;
  r: boolean;
  t: boolean;
  d: string;
}
export function Libreria() {
  const [voci, setVoci] = useState<Voce[] | null>(null);
  const [c, setC] = useState('Letture graduate');
  const [t, setT] = useState('');
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/libreria.json`)
      .then((r) => r.json() as Promise<Voce[]>)
      .then(setVoci, () => setVoci([]));
  }, []);
  const cat = useMemo(() => [...new Set((voci ?? []).map((v) => v.c))].sort(), [voci]);
  const lista = (voci ?? [])
    .filter((v) => (t ? `${v.n} ${v.d}`.toLowerCase().includes(t.toLowerCase()) : v.c === c))
    .sort((a, b) => Number(b.t) - Number(a.t));
  return (
    <div className="pagina">
      <header className="testata">
        <h1>Libreria</h1>
      </header>
      <div className="blocco pila">
        <p>Siti, canali e strumenti da aprire fuori dall’app.</p>
        <input
          type="search"
          aria-label="Cerca nella libreria"
          placeholder="Cerca"
          value={t}
          onChange={(e) => setT(e.target.value)}
        />
        <Scelte
          nome="Categoria"
          scorre
          valori={cat.map((k) => [k, k] as const)}
          valore={t ? '' : c}
          cambia={(v) => (setT(''), setC(v))}
        />
        {voci?.length === 0 && <p>La libreria si carica solo con la connessione.</p>}
        <ul className="elenco">
          {lista.slice(0, 120).map((v) => (
            <li key={v.u}>
              <a className="voce" href={v.u} target="_blank" rel="noreferrer">
                <span className="cresce">
                  <b>{v.n}</b>
                  <span className="grigio piccolo" style={{ display: 'block' }}>
                    {[
                      v.l,
                      v.k ? 'a pagamento' : v.f ? 'in parte a pagamento' : 'gratis',
                      v.r ? 'serve un account' : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                  <span className="piccolo taglia2" lang="en">
                    {v.d}
                  </span>
                </span>
                <ExternalLink aria-hidden />
              </a>
            </li>
          ))}
        </ul>
        <p className="grigio piccolo">
          Elenco e descrizioni in inglese dal progetto{' '}
          <a href="https://github.com/topics/chinese-immersion" target="_blank" rel="noreferrer">
            chinese-immersion-library
          </a>{' '}
          (CC0).
        </p>
      </div>
    </div>
  );
}
