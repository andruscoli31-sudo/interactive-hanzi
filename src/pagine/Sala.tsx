// Sala: la prima pagina, componibile. Ogni sezione ha una forma sua, come le parti di una rivista.
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { consiglia } from '../core/consigli';
import type { Consiglio } from '../core/consigli';
import { nomeLivello } from '../core/livello';
import { nudo } from '../dati/azioni';
import { catalogo, testoApp, trova } from '../dati/catalogo';
import { SEZIONI } from '../dati/impostazioni';
import type { Sezione } from '../dati/impostazioni';
import { comuni as depComuni, db, useDeposito, useComuni, useImpostazioni } from '../dati/stato';
import type { Contenuto, Tipo } from '../dati/tipi';
import { useContesto, useStati, useVivo } from '../app/agganci';
import { Dritta, Foto, Titolo, mancaYt } from '../componenti/base';
import { Dorso, Portata, VaiA } from '../componenti/elenchi';
import { Settimana } from './Diario';
import { useVetrina } from '../app/vetrina';

export function useVisibili(): Contenuto[] {
  const cat = useDeposito(catalogo);
  const i = useImpostazioni();
  return useMemo(
    () =>
      [...cat.mie, ...cat.voci, ...cat.letture].filter(
        (c) =>
          i.tipi.includes(c.tipo) &&
          !i.fontiSpente.includes(c.fonteId) &&
          (!i.soloLivello || !c.livello || Math.abs(c.livello - i.livello) <= 1),
      ),
    [cat, i.tipi, i.fontiSpente, i.soloLivello, i.livello],
  );
}

export function Sala() {
  const cat = useDeposito(catalogo);
  const i = useImpostazioni();
  const x = useContesto();
  const visibili = useVisibili();
  const scelti = useMemo(() => {
    const di = (t: Tipo[]) => visibili.filter((c) => t.includes(c.tipo));
    const tutti = consiglia(di(['video', 'musica', 'podcast', 'blog', 'notizie']), x, 14);
    const apertura =
      tutti.find(
        (r) => r.c.img && r.c.video && (nudo(r.c.titolo).match(/[㐀-鿿]/g)?.length ?? 0) >= 4,
      ) ?? tutti[0];
    const resto = tutti.filter((r) => r !== apertura).slice(0, 6);
    const usati = new Set([apertura, ...resto].filter(Boolean).map((r) => r!.c.id));
    const altri = (t: Tipo[], n: number) =>
      consiglia(
        di(t).filter((c) => !usati.has(c.id)),
        x,
        n,
      );
    return {
      apertura,
      resto,
      letture: consiglia(di(['lettura', 'chengyu', 'classico']), x, 8, 8),
      notizie: di(['notizie'])
        .filter((c, k, a) => !usati.has(c.id) && a.findIndex((y) => y.fonteId === c.fonteId) === k)
        .slice(0, 7),
      musica: altri(['musica'], 10),
      podcast: altri(['podcast'], 6),
      poesie: visibili.filter((c) => c.tipo === 'poesia'),
    };
  }, [visibili, x]);
  useVetrina(scelti.apertura, scelti.resto);

  const forme: Record<Sezione, () => React.ReactNode> = {
    apertura: () => scelti.apertura && <Apertura key={scelti.apertura.c.id} r={scelti.apertura} />,
    continua: () => <Continua />,
    parole: () => <Parole />,
    carta: () =>
      scelti.resto.length > 0 && (
        <>
          <Capo t={SEZIONI.carta} a="/scopri" n="Scopri altro" />
          <ul className="menu">
            {scelti.resto.map((r) => (
              <li key={r.c.id}>
                <Portata c={r.c} percento={r.percento} motivo={r.motivi[0]} />
              </li>
            ))}
          </ul>
        </>
      ),
    letture: () =>
      scelti.letture.length > 0 && (
        <>
          <Capo t={SEZIONI.letture} a="/letture" n="Tutte" />
          <div className="striscia dorsi">
            {scelti.letture.map((r) => (
              <Dorso
                key={r.c.id}
                c={r.c}
                note={`${nomeLivello(r.c.livello)}, ${r.percento}% note`}
              />
            ))}
          </div>
        </>
      ),
    notizie: () =>
      scelti.notizie.length > 0 && (
        <>
          <Capo t={SEZIONI.notizie} a="/scopri?tipo=notizie" n="Tutte" />
          <div className="gazzetta">
            {scelti.notizie.map((c, k) => (
              <VaiA key={c.id} c={c}>
                {k === 0 && c.img && <Foto c={c} />}
                <span className="testata-editore">{c.editore}</span>
                <Titolo c={c} />
              </VaiA>
            ))}
          </div>
        </>
      ),
    poesia: () => scelti.poesie.length > 0 && <Poesia tutte={scelti.poesie} />,
    musica: () =>
      scelti.musica.length > 0 && (
        <>
          <Capo t={SEZIONI.musica} a="/scopri?tipo=musica" n="Tutta" />
          <div className="striscia dischi">
            {scelti.musica.map(({ c }) => (
              <VaiA key={c.id} c={c}>
                <Foto c={c} />
                <Titolo c={c} pinyin={false} />
                <span className="grigio piccolo taglia1">{c.editore}</span>
              </VaiA>
            ))}
          </div>
        </>
      ),
    podcast: () =>
      scelti.podcast.length > 0 && (
        <>
          <Capo t={SEZIONI.podcast} a="/scopri?tipo=podcast" n="Tutti" />
          <ul className="menu">
            {scelti.podcast.map((r) => (
              <li key={r.c.id}>
                <Portata c={r.c} />
              </li>
            ))}
          </ul>
        </>
      ),
    diario: () => (
      <>
        <Capo t={SEZIONI.diario} a="/io/diario" n="Apri" />
        <div className="blocco" style={{ marginBottom: 0 }}>
          <Settimana />
        </div>
      </>
    ),
  };
  return (
    <div className="pagina sala">
      <header className="testata">
        <span className="sigillo" lang="zh" aria-hidden>
          茶
        </span>
        <h1 style={{ fontSize: '1.45rem' }}>Interactive Hanzi</h1>
        <Link className="tondo" to="/cerca" aria-label="Cerca">
          <Search aria-hidden />
        </Link>
      </header>
      <Dritta id="sala">
        Tieni premuto un contenuto per metterlo in una raccolta. In Io, Impostazioni scegli quali
        sezioni vedere qui e in che ordine.
      </Dritta>
      {cat.errore && <p className="blocco grigio">{cat.errore}</p>}
      {i.home.map((s) => {
        const f = forme[s]();
        return f ? (
          <section key={s} aria-label={SEZIONI[s]}>
            {f}
          </section>
        ) : null;
      })}
    </div>
  );
}
function Capo({ t, a, n }: { t: string; a: string; n: string }) {
  return (
    <div className="capo">
      <h2>{t}</h2>
      <Link to={a}>{n}</Link>
    </div>
  );
}
function Apertura({ r }: { r: Consiglio }) {
  // Nell'insegna solo i caratteri, tagliati dove finisce una parola.
  let t = '';
  for (const p of r.c.titolo) {
    if (!p.p.length) {
      if (t.length >= 5) break;
      continue;
    }
    if ([...(t + p.t)].length > 11) break;
    t += p.t;
  }
  const verbo = r.c.video ? 'Guarda' : r.c.audio ? 'Ascolta' : 'Leggi';
  // Prima la copertina grande; se manca, quella piccola senza le fasce nere.
  const [piccola, setPiccola] = useState(false);
  const img =
    r.c.video && !piccola ? `https://i.ytimg.com/vi/${r.c.video}/hq720.jpg` : (r.c.img ?? '');
  return (
    <div className="apertura">
      <VaiA c={r.c} className="porta" nome={nudo(r.c.titolo)}>
        <img
          className={piccola ? 'fasce' : undefined}
          src={img}
          alt=""
          fetchPriority="high"
          referrerPolicy="no-referrer"
          onError={() => setPiccola(true)}
          onLoad={(e) => mancaYt(e.currentTarget) && setPiccola(true)}
        />
      </VaiA>
      {t && (
        <VaiA c={r.c} className="insegna">
          <span lang="zh">{t}</span>
        </VaiA>
      )}
      <div className="sotto-porta">
        <p className="perche">
          {r.motivi[0] ?? 'Scelto per te'}
          <span
            className="grigio piccolo"
            style={{ display: 'block', fontFamily: 'var(--ui)', fontStyle: 'normal' }}
          >
            {r.c.editore}
          </span>
        </p>
        <VaiA c={r.c} className="btn pieno" nome={`${verbo}: ${nudo(r.c.titolo)}`}>
          <span>{verbo}</span>
        </VaiA>
      </div>
    </div>
  );
}
function Continua() {
  const lista = useVivo(
    async () => {
      const p = await db.progressi
        .orderBy('aperto')
        .reverse()
        .filter((y) => !y.finito && (y.ms > 5000 || y.riga > 0))
        .limit(8)
        .toArray();
      return (await Promise.all(p.map(async (y) => ({ p: y, c: await trova(y.id) })))).filter(
        (y): y is { p: (typeof p)[0]; c: Contenuto } => !!y.c,
      );
    },
    [],
    [],
  );
  if (!lista.length) return null;
  return (
    <>
      <div className="capo">
        <h2>{SEZIONI.continua}</h2>
      </div>
      <div className="striscia">
        {lista.map(({ p, c }) => (
          <VaiA key={c.id} c={c} className="ripresa">
            <Foto c={c} />
            {c.durata ? (
              <span className="avanza" aria-hidden>
                <i style={{ width: `${Math.min(100, p.ms / 10 / c.durata)}%` }} />
              </span>
            ) : null}
            <Titolo c={c} righe={1} />
          </VaiA>
        ))}
      </div>
    </>
  );
}
/** Le parole da ripassare oggi in Studio: da qui si vanno a cercare nel cinese vero. */
function Parole() {
  const stati = useStati();
  const { minuti } = useComuni();
  const parole = useMemo(() => {
    const ora = new Date().toISOString();
    return [...stati.values()]
      .filter(
        (s) =>
          s.stato !== 'bozza' &&
          [...s.zh].length <= 5 &&
          (s.debole || (s.scadenza && s.scadenza <= ora)),
      )
      .sort(
        (a, b) =>
          Number(b.debole) - Number(a.debole) || (a.scadenza ?? '').localeCompare(b.scadenza ?? ''),
      )
      .slice(0, 14);
  }, [stati]);
  if (!parole.length) return null;
  return (
    <>
      <div className="capo">
        <h2>{SEZIONI.parole}</h2>
        <a href="/hanzi-studio/allenamento">Ripassa in Studio</a>
      </div>
      <div className="striscia cartellini" data-minuti={minuti}>
        {parole.map((s) => (
          <Link
            key={s.lemmaId}
            to={`/parola/${encodeURIComponent(s.zh)}`}
            className={`cartellino${s.debole ? ' debole' : ''}`}
            aria-label={`${s.zh}, ${s.pinyin}, ${s.significato}${s.debole ? ', difficile per te' : ''}`}
          >
            <span lang="zh">{s.zh}</span>
            {depComuni.get().pinyin && <span className="py">{s.pinyin}</span>}
          </Link>
        ))}
      </div>
    </>
  );
}
function Poesia({ tutte }: { tutte: Contenuto[] }) {
  const [giorno] = useState(() => Math.floor(Date.now() / 86400000));
  const c = tutte[giorno % tutte.length];
  const t = testoApp(c.id);
  return (
    <VaiA c={c} className="rotolo">
      <span className="versi" lang="zh">
        {t?.righe.map((r, k) => (
          <span key={k} style={{ display: 'block' }}>
            {nudo(r.t).replace(/[，。？！]/g, '')}
          </span>
        ))}
      </span>
      <span className="firma" lang="zh">
        {nudo(c.titolo)}
        {'\u3000'}
        {c.editore.split(' ')[0]}
      </span>
    </VaiA>
  );
}
