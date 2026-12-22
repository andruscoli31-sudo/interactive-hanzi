// Lettore unico: video, audio o testo con trascrizione toccabile, traduzione, ciclo A–B, esercizi e invio a Hanzi Studio.
import {
  ArrowLeft,
  BookmarkPlus,
  Dumbbell,
  ExternalLink,
  Languages,
  ListMusic,
  MoreHorizontal,
  Pause,
  Play,
  Repeat1,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Parola } from '../core/annota';
import { statoDi } from '../core/consigli';
import { copertura, livelloParola, livelloTesto, nomeLivello } from '../core/livello';
import { orario, rigaA } from '../core/sottotitoli';
import { completa, ricorda, testoDi, trova } from '../dati/catalogo';
import { inviaAStudio, nudo, pinyinDi, segnaApertura, segnaPunto } from '../dati/azioni';
import { cambiaComuni, db, useDeposito, useComuni, useImpostazioni } from '../dati/stato';
import type { Contenuto, Riga, Testo } from '../dati/tipi';
import { linkGrammatica, ritornoValido } from '../ponte/contratto';
import { strutture } from '../core/grammatica';
import { useHsk, useStati, useVivo } from '../app/agganci';
import { avvisa, errore, successo } from '../app/avvisi';
import { suona as suono } from '../audio/suoni';
import * as P from '../audio/player';
import { Caricamento, Dritta, Foglio, Foto, Scelte, Zh, nomeTipo } from '../componenti/base';
import { daRaccogliere } from '../componenti/elenchi';
import { SchedaParola, qui } from '../componenti/SchedaParola';
import { AggiungiTesto } from '../componenti/AggiungiTesto';
import { Esercizi } from '../componenti/Esercizi';
import { Traduzione } from '../componenti/Traduzione';

const senza: Riga[] = [];

export function Lettore() {
  const { id = '' } = useParams();
  const [c, setC] = useState<Contenuto | null | undefined>(undefined);
  const inizio = useVivo(() => db.progressi.get(id).then((p) => p ?? null), [id], undefined);
  const [punto, setPunto] = useState<{ ms: number; riga: number } | null>(null);
  const [q] = useSearchParams();
  useEffect(() => {
    let vivo = true;
    void trova(id).then(async (x) => {
      if (!vivo) return;
      setC(x);
      if (!x) return;
      const p = await db.progressi.get(id);
      const ms = q.get('ms');
      const riga = q.get('riga');
      setPunto({
        ms: ms !== null ? Number(ms) || 0 : p?.finito ? 0 : (p?.ms ?? 0),
        riga: riga !== null ? Number(riga) || 0 : p?.finito ? 0 : (p?.riga ?? 0),
      });
      void ricorda(x);
      void segnaApertura(x);
      const pieno = await completa(x).catch(() => x);
      if (vivo && pieno !== x) {
        setC(pieno);
        void ricorda(pieno);
      }
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- il punto di partenza vale solo all'apertura
  }, [id]);
  if (c === undefined || (c && !punto)) return <Caricamento testo="Apro il contenuto…" />;
  if (!c || !punto) {
    return (
      <div className="vuoto">
        <span className="segno" lang="zh">
          无
        </span>
        <p>Questo contenuto non è più nel catalogo e non era salvato.</p>
        <a className="btn giada" href={`${import.meta.env.BASE_URL}scopri`}>
          Scopri altro
        </a>
      </div>
    );
  }
  return <Leggio key={c.id} c={c} punto={punto} minuti={inizio?.minuti ?? 0} />;
}

function Leggio({
  c,
  punto,
  minuti,
}: {
  c: Contenuto;
  punto: { ms: number; riga: number };
  minuti: number;
}) {
  const vai = useNavigate();
  const l = useLocation();
  const [q] = useSearchParams();
  const i = useImpostazioni();
  const comuni = useComuni();
  const testo = useVivo<Testo | null>(() => testoDi(c.id), [c.id], null);
  const s = useDeposito(P.player);
  const mio = s.contenuto?.id === c.id;
  const righe = testo?.righe ?? senza;
  const conMedia = !!(c.video || c.audio || c.bili);
  const conOrari = righe.some((r) => r.da !== undefined);
  const posto = useRef<HTMLDivElement>(null);
  const [parola, setParola] = useState<{ p: Parola; k: number; riga?: Riga; i?: number } | null>(
    null,
  );
  const [foglio, setFoglio] = useState<
    'testo' | 'esercizi' | 'traduci' | 'velocita' | 'altro' | null
  >(null);
  const [aperta, setAperta] = useState<number | null>(punto.riga || null);
  const [traduci, setTraduci] = useState<ReadonlySet<number>>(new Set());
  const ferma = useRef(0);

  // Apre il lettore giusto. Il video vive in questa pagina; l'audio continua anche fuori.
  useEffect(() => {
    if (c.video && !c.soloFuori && posto.current) {
      void P.apriVideo(c, posto.current, punto.ms);
      return () => P.chiudi();
    }
    if (c.audio) P.apriAudio(c, punto.ms);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- si apre una volta per contenuto
  }, [c.id, c.video, c.audio]);
  useEffect(() => {
    P.impostaRighe(righe);
    if (!c.video && !c.audio && !c.bili && righe.length) {
      P.apriVoce(c, punto.riga);
      return () => P.chiudi();
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- il punto di partenza vale solo all'apertura
  }, [righe, c.id]);

  const attiva = !mio
    ? -1
    : s.motore === 'voce'
      ? s.attivo
        ? s.riga
        : -1
      : conOrari
        ? rigaA(righe, s.ms)
        : -1;
  // Segue la riga attiva, ma si ferma per un po' se scorri a mano.
  useEffect(() => {
    if (!i.segui || attiva < 0 || Date.now() - ferma.current < 6000) return;
    document
      .getElementById(`rigo-${attiva}`)
      ?.scrollIntoView({ block: 'center', behavior: i.animazioni ? 'smooth' : 'auto' });
  }, [attiva, i.segui, i.animazioni]);
  useEffect(() => {
    if (punto.riga > 0 && righe.length)
      document.getElementById(`rigo-${punto.riga}`)?.scrollIntoView({ block: 'center' });
  }, [righe.length, punto.riga]);
  useEffect(() => {
    const f = () => (ferma.current = Date.now());
    addEventListener('wheel', f, { passive: true });
    addEventListener('touchmove', f, { passive: true });
    return () => {
      removeEventListener('wheel', f);
      removeEventListener('touchmove', f);
    };
  }, []);
  // Tempo di lettura senza riproduzione: conta solo con la pagina visibile e un gesto recente.
  useEffect(() => {
    let gesto = Date.now();
    const f = () => (gesto = Date.now());
    const ev = ['pointerdown', 'scroll', 'keydown'] as const;
    ev.forEach((e) => addEventListener(e, f, { passive: true }));
    const t = setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !P.player.get().attivo &&
        Date.now() - gesto < 60000 &&
        righe.length
      )
        void segnaPunto(c.id, { secondi: 15 });
    }, 15000);
    return () => {
      ev.forEach((e) => removeEventListener(e, f));
      clearInterval(t);
    };
  }, [c.id, righe.length]);

  const ritorno = ritornoValido(q.get('da'));
  const indietro = () => {
    suono('indietro');
    if (ritorno) location.assign(ritorno);
    else if ((l.state as { da?: string } | null)?.da) vai(-1);
    else vai('/');
  };
  // Il punto esatto a cui tornare da Studio.
  const quiOra = useCallback(() => {
    const p = P.player.get();
    const u = new URLSearchParams();
    if (p.motore && p.motore !== 'voce' && p.ms > 0) u.set('ms', String(Math.round(p.ms)));
    if (parola?.i) u.set('riga', String(parola.i));
    return qui({ pathname: l.pathname, search: u.size ? `?${u}` : '' });
  }, [l.pathname, parola]);

  const mandaFrase = async (r: Riga, k: number) => {
    try {
      const nuovo = await inviaAStudio({
        tipo: 'frase',
        zh: nudo(r.t),
        pinyin: pinyinDi(r.t),
        significatoIt: r.it,
        contenuto: c,
        riga: r,
        indice: k,
      });
      suono(nuovo ? 'invia' : 'tocco');
      avvisa(nuovo ? 'La frase è in arrivo in Hanzi Studio' : 'Questa frase è già in arrivo');
    } catch (e) {
      errore(e);
    }
  };
  const tocca = (p: Parola, k: number, riga?: Riga, n?: number) => {
    if (s.motore === 'youtube' || s.motore === 'audio') P.pausa();
    suono('tocco');
    setParola({ p, k, riga, i: n });
    if (n !== undefined) void segnaPunto(c.id, { riga: n });
  };
  const inAb = (k: number) => {
    if (!mio || s.a === null || s.b === null) return false;
    if (s.motore === 'voce') return k >= s.a && k <= s.b;
    const r = righe[k];
    return r.da !== undefined && r.da < s.b && (r.a ?? r.da) > s.a;
  };
  const poesia = c.tipo === 'poesia';
  const vediIt = (k: number) => (i.traduzione === 'sempre' ? !traduci.has(k) : traduci.has(k));

  return (
    <div className={`leggio${conMedia ? ' con-media' : ''}${poesia ? ' poesia' : ''}`}>
      <div className="cima">
        <div className="testata">
          <button
            className="tondo"
            onClick={indietro}
            aria-label={ritorno?.startsWith('/hanzi-studio/') ? 'Torna a Hanzi Studio' : 'Indietro'}
          >
            <ArrowLeft aria-hidden />
          </button>
          <span className="grigio piccolo taglia1" style={{ flex: 1 }}>
            {ritorno?.startsWith('/hanzi-studio/') ? 'Torna a Hanzi Studio' : c.editore}
          </span>
          <button
            className="tondo"
            aria-pressed={comuni.pinyin}
            onClick={() => cambiaComuni({ pinyin: !comuni.pinyin })}
            aria-label="pīn, pinyin"
          >
            <span className="sigla">pīn</span>
          </button>
          <button className="tondo" onClick={() => daRaccogliere.set(c)} aria-label="Salva">
            <BookmarkPlus aria-hidden />
          </button>
          <button className="tondo" onClick={() => setFoglio('altro')} aria-label="Altro">
            <MoreHorizontal aria-hidden />
          </button>
        </div>
        {(c.video || c.bili) && (
          <div className="schermo">
            {c.bili ? (
              <iframe
                title="Video di Bilibili"
                src={`https://player.bilibili.com/player.html?bvid=${c.bili}&autoplay=0&high_quality=1`}
                allowFullScreen
                referrerPolicy="no-referrer"
              />
            ) : c.soloFuori || (mio && s.errore) ? (
              <div className="avviso">
                <p>
                  {c.soloFuori || s.errore === 'non-incorporabile'
                    ? 'Chi ha pubblicato questo video permette di guardarlo solo su YouTube.'
                    : s.errore}
                </p>
                <a className="btn pieno" href={c.url ?? '#'} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden />
                  Apri su YouTube
                </a>
              </div>
            ) : (
              <div ref={posto} />
            )}
          </div>
        )}
        {c.audio && !c.video && (
          <div className="piatto">
            <Foto c={c} durata={false} />
            <div style={{ minWidth: 0 }}>
              <p className="testata-editore">{c.editore}</p>
              <p className="grigio piccolo">
                L’ascolto continua anche se cambi pagina o spegni lo schermo.
              </p>
              {mio && s.errore && <p className="errore">{s.errore}</p>}
            </div>
          </div>
        )}
      </div>
      <div className="corpo-testo">
        <header className="intesta">
          <h1>
            <Zh
              parole={c.titolo}
              onParola={(p, k) => tocca(p, k)}
              scelta={parola && !parola.riga ? parola.k : null}
            />
          </h1>
          {c.titoloIt && (
            <p style={{ font: 'italic 500 1.15rem/1.35 var(--titoli)' }}>{c.titoloIt}</p>
          )}
          <p className="grigio piccolo">
            {[
              c.editore,
              nomeTipo(c),
              c.livello ? nomeLivello(c.livello) : '',
              minuti >= 1 ? `${Math.round(minuti)} min con questo` : '',
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </header>
        <Dritta id="lettore">
          Tocca una parola per capirla e mandarla in Studio. La sottolineatura dice a che punto è:
          continua se la studi, tratteggiata se è in bozza, puntinata se è nuova. Le parole
          consolidate restano pulite.
        </Dritta>
        <ParoleChiave c={c} righe={righe} tocca={tocca} />
        {righe.length > 0 ? (
          <ol className="righe">
            {righe.map((r, k) => (
              <li
                key={k}
                id={`rigo-${k}`}
                className={`rigo${attiva === k ? ' attiva' : ''}${inAb(k) ? ' in-ab' : ''}`}
                aria-current={attiva === k ? 'true' : undefined}
                onClick={() => setAperta(aperta === k ? null : k)}
              >
                <Zh
                  parole={r.t}
                  onParola={(p, j) => tocca(p, j, r, k)}
                  scelta={parola?.i === k ? parola.k : null}
                />
                {r.it && vediIt(k) && <p className="it">{r.it}</p>}
                <div className="azioni" onClick={(e) => e.stopPropagation()}>
                  {(r.da !== undefined || s.motore === 'voce') && (
                    <button
                      className="ora"
                      onClick={() => (successo('riproduci'), P.vaiRiga(k, true))}
                      aria-label={
                        r.da !== undefined
                          ? `${orario(r.da)}, riproduci da qui`
                          : `Leggi da qui, riga ${k + 1}`
                      }
                    >
                      {r.da !== undefined ? orario(r.da) : <Play size={18} aria-hidden />}
                    </button>
                  )}
                  {(aperta === k || attiva === k) && (
                    <>
                      <button
                        className="tondo"
                        onClick={() => P.soloRiga(k, i.ripeti)}
                        aria-label={`Ripeti la frase ${i.ripeti} volte`}
                      >
                        <Repeat1 aria-hidden />
                      </button>
                      <button
                        className="tondo"
                        onClick={() => void mandaFrase(r, k)}
                        aria-label="Manda la frase a Hanzi Studio"
                      >
                        <Send aria-hidden />
                      </button>
                    </>
                  )}
                  {r.it && i.traduzione !== 'nascosta' && (
                    <button
                      className="tondo"
                      aria-label={vediIt(k) ? 'Nascondi la traduzione' : 'Mostra la traduzione'}
                      onClick={() => {
                        const n = new Set(traduci);
                        if (n.has(k)) n.delete(k);
                        else n.add(k);
                        setTraduci(n);
                        successo('traduzione');
                      }}
                    >
                      <Languages aria-hidden />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <SenzaTesto c={c} tocca={tocca} apri={() => setFoglio('testo')} />
        )}
      </div>
      {(mio || righe.length > 0) && !(c.video && s.errore) && !c.soloFuori && (
        <Comandi
          c={c}
          esercizi={() => setFoglio('esercizi')}
          velocita={() => setFoglio('velocita')}
          conRighe={righe.length > 0}
          attiva={attiva}
        />
      )}
      {parola && (
        <SchedaParola
          parola={parola.p}
          riga={parola.riga}
          indice={parola.i}
          contenuto={c}
          ms={s.motore === 'voce' ? null : s.ms || null}
          ritorno={quiOra()}
          chiudi={() => setParola(null)}
        />
      )}
      {foglio === 'testo' && <AggiungiTesto c={c} testo={testo} chiudi={() => setFoglio(null)} />}
      {foglio === 'esercizi' && testo && (
        <Esercizi
          c={c}
          righe={righe}
          da={Math.max(0, attiva >= 0 ? attiva : (aperta ?? 0))}
          chiudi={() => setFoglio(null)}
        />
      )}
      {foglio === 'traduci' && testo && (
        <Traduzione c={c} testo={testo} chiudi={() => setFoglio(null)} />
      )}
      {foglio === 'velocita' && (
        <Foglio titolo="Velocità" chiudi={() => setFoglio(null)}>
          <Scelte
            nome="Velocità"
            valori={[0.5, 0.6, 0.75, 0.85, 1, 1.25, 1.5].map(
              (v) => [v, `${String(v).replace('.', ',')}×`] as const,
            )}
            valore={s.velocita}
            cambia={P.cambiaVelocita}
          />
        </Foglio>
      )}
      {foglio === 'altro' && (
        <Foglio titolo="Questo contenuto" chiudi={() => setFoglio(null)}>
          <ul className="elenco">
            <li>
              <button className="voce" onClick={() => setFoglio('testo')}>
                <ListMusic aria-hidden />
                <span className="cresce">
                  {righe.length ? 'Cambia il testo' : 'Aggiungi il testo'}
                </span>
              </button>
            </li>
            {righe.length > 0 && (
              <li>
                <button className="voce" onClick={() => setFoglio('traduci')}>
                  <Languages aria-hidden />
                  <span className="cresce">Traduzione italiana con un’AI</span>
                </button>
              </li>
            )}
            {c.url && (
              <li>
                <a className="voce" href={c.url} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden />
                  <span className="cresce">Apri sul sito di {c.editore}</span>
                </a>
              </li>
            )}
            <li>
              <button
                className="voce"
                onClick={() => {
                  const url =
                    c.url ?? `${location.origin}${qui({ pathname: l.pathname, search: '' })}`;
                  if (navigator.share)
                    void navigator.share({ title: nudo(c.titolo), url }).catch(() => undefined);
                  else
                    void navigator.clipboard
                      .writeText(url)
                      .then(() => avvisa('Link copiato'), errore);
                }}
              >
                <Share2 aria-hidden />
                <span className="cresce">Condividi il link</span>
              </button>
            </li>
          </ul>
          <p className="grigio piccolo" style={{ paddingTop: '1rem' }}>
            {c.fonteId.startsWith('app-')
              ? 'Testo e traduzione preparati per questa app con l’aiuto di un’AI, non riletti da un madrelingua (le opere antiche sono di pubblico dominio).'
              : `Il contenuto appartiene a ${c.editore || 'chi lo ha pubblicato'}: qui si vede con il lettore ufficiale o con il link alla fonte.`}
          </p>
        </Foglio>
      )}
    </div>
  );
}

function ParoleChiave({
  c,
  righe,
  tocca,
}: {
  c: Contenuto;
  righe: readonly Riga[];
  tocca: (p: Parola, k: number, r?: Riga, i?: number) => void;
}) {
  const stati = useStati();
  const hsk = useHsk();
  const { livello } = useImpostazioni();
  const x = useMemo(() => {
    const tutte = righe.length ? righe.flatMap((r) => r.t) : [...c.titolo, ...c.estratto];
    const cop = copertura(tutte, statoDi(stati), hsk, livello);
    const conta = new Map<string, number>();
    for (const p of tutte) if (p.p.length) conta.set(p.t, (conta.get(p.t) ?? 0) + 1);
    // Prima le parole nuove che si ripetono di più e più vicine al proprio livello.
    const chiave = cop.daStudiare
      .filter((w) => [...w].length > 1 || livelloParola(w, hsk) <= livello + 1)
      .sort(
        (a, b) =>
          (conta.get(b)! - conta.get(a)!) * 2 + (livelloParola(a, hsk) - livelloParola(b, hsk)),
      )
      .slice(0, 8);
    return { cop, chiave, livello: righe.length ? livelloTesto(tutte, hsk) : 0 };
  }, [c, righe, stati, hsk, livello]);
  const l = useLocation();
  const gramm = useMemo(() => strutture(righe), [righe]);
  if (x.cop.totale < 3) return null;
  return (
    <section className="scheda" aria-label="Prima di cominciare">
      <p>
        <b>Conosci il {x.cop.percento}% delle parole</b> {righe.length ? 'del testo' : 'del titolo'}
        {x.livello > 0 && <span className="grigio">, livello {nomeLivello(x.livello)}</span>}
      </p>
      {x.chiave.length > 0 && (
        <div
          className="scelte scorre"
          style={{ marginTop: '0.6rem' }}
          role="group"
          aria-label="Parole chiave"
        >
          {x.chiave.map((w) => {
            const n = righe.findIndex((r) => r.t.some((p) => p.t === w));
            const fonte = n >= 0 ? righe[n].t : [...c.titolo, ...c.estratto];
            const k = fonte.findIndex((p) => p.t === w);
            return (
              <button
                key={w}
                className="scelta"
                onClick={() =>
                  tocca(
                    fonte[k],
                    n >= 0 ? k : -1,
                    n >= 0 ? righe[n] : undefined,
                    n >= 0 ? n : undefined,
                  )
                }
              >
                <span lang="zh" className="zh" style={{ fontSize: '1.2rem' }}>
                  {w}
                </span>
                <span className="py" style={{ color: 'inherit' }}>
                  {fonte[k].p.join('')}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {gramm.length > 0 && (
        <p className="piccolo" style={{ marginTop: '0.7rem' }}>
          Grammatica in questo testo:{' '}
          {gramm.map((g, k) => (
            <span key={g.id}>
              {k > 0 && ', '}
              <a
                href={linkGrammatica(
                  g.id,
                  qui({ pathname: l.pathname, search: `?riga=${g.riga}` }),
                )}
                lang="zh"
              >
                {g.nome}
              </a>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

function SenzaTesto({
  c,
  tocca,
  apri,
}: {
  c: Contenuto;
  tocca: (p: Parola, k: number, r?: Riga, i?: number) => void;
  apri: () => void;
}) {
  const estratto: Riga = { t: c.estratto };
  const media = c.video || c.audio || c.bili;
  return (
    <div className="pila" style={{ padding: `1rem var(--passo) 8rem` }}>
      {c.estratto.length > 0 && (
        <div className="rigo" style={{ paddingInline: 0, border: 0 }}>
          <Zh parole={c.estratto} onParola={(p, k) => tocca(p, k, estratto)} />
        </div>
      )}
      {c.url && !media && (
        <a className="btn pieno" href={c.url} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden />
          Leggi tutto su {c.editore}
        </a>
      )}
      <h2 style={{ fontSize: '1.35rem', marginTop: '0.6rem' }}>
        {media ? 'Vuoi seguire le parole mentre ascolti?' : 'Vuoi leggerlo qui, parola per parola?'}
      </h2>
      <p>
        {c.tipo === 'musica'
          ? 'Cerca il testo della canzone, oppure incollalo: ogni parola diventa toccabile.'
          : media
            ? 'Aggiungi la trascrizione: la copi da YouTube in pochi secondi, oppure carichi un file di sottotitoli.'
            : 'Copia il testo dal sito e incollalo qui: resta solo tuo, sul tuo archivio.'}
      </p>
      <button className="btn giada" onClick={apri}>
        <ListMusic aria-hidden />
        Aggiungi il testo
      </button>
    </div>
  );
}

function Comandi({
  esercizi,
  velocita,
  conRighe,
  attiva,
}: {
  c: Contenuto;
  esercizi: () => void;
  velocita: () => void;
  conRighe: boolean;
  attiva: number;
}) {
  const s = useDeposito(P.player);
  const i = useImpostazioni();
  if (!s.motore) return null;
  const nomeAB =
    s.a === null
      ? 'Segna l’inizio del ciclo A–B'
      : s.b === null
        ? 'Segna la fine del ciclo'
        : 'Togli il ciclo A–B';
  return (
    <div className="comandi" role="group" aria-label="Riproduzione">
      {s.motore !== 'voce' && s.durata > 0 && (
        <div className="cursore">
          <span>{orario(s.ms)}</span>
          <input
            type="range"
            min={0}
            max={s.durata}
            step={500}
            value={Math.min(s.ms, s.durata)}
            onChange={(e) => P.vaiA(Number(e.target.value))}
            aria-label="Posizione"
            aria-valuetext={orario(s.ms)}
          />
          <span>{orario(s.durata)}</span>
        </div>
      )}
      <div className="riga">
        <button
          className="tondo"
          onClick={velocita}
          aria-label={`Velocità ${String(s.velocita).replace('.', ',')}×`}
        >
          <span className="sigla">{String(s.velocita).replace('.', ',')}×</span>
        </button>
        <button
          className="tondo"
          onClick={P.segnaAB}
          aria-pressed={s.a !== null}
          aria-label={nomeAB}
        >
          <span className="sigla">{s.a !== null && s.b === null ? 'A…' : 'A–B'}</span>
        </button>
        <button
          className="tondo"
          onClick={() => P.salta(-1)}
          aria-label={s.motore === 'voce' ? 'Riga precedente' : `Indietro di ${i.salto} secondi`}
        >
          <RotateCcw aria-hidden />
        </button>
        <button
          className="tondo grande"
          onClick={() => (successo('riproduci'), P.alterna())}
          aria-label={
            s.attivo ? 'Pausa' : s.motore === 'voce' ? 'Leggi con la voce sintetica' : 'Riproduci'
          }
        >
          {s.attivo ? (
            <Pause aria-hidden fill="currentColor" />
          ) : (
            <Play aria-hidden fill="currentColor" />
          )}
        </button>
        <button
          className="tondo"
          onClick={() => P.salta(1)}
          aria-label={s.motore === 'voce' ? 'Riga successiva' : `Avanti di ${i.salto} secondi`}
        >
          <RotateCw aria-hidden />
        </button>
        <button
          className="tondo"
          disabled={!conRighe || (attiva < 0 && s.motore !== 'voce')}
          style={{ opacity: conRighe && (attiva >= 0 || s.motore === 'voce') ? 1 : 0.4 }}
          onClick={() => P.soloRiga(attiva >= 0 ? attiva : s.riga, i.ripeti)}
          aria-label="Ripeti la frase"
        >
          <Repeat1 aria-hidden />
        </button>
        <button
          className="tondo"
          disabled={!conRighe}
          style={{ opacity: conRighe ? 1 : 0.4 }}
          onClick={esercizi}
          aria-label="Dettato e ripetizione ad alta voce"
        >
          <Dumbbell aria-hidden />
        </button>
      </div>
    </div>
  );
}
