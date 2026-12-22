// Raccolte: salvati, raccolte annidate con tag, cronologia e parole inviate a Hanzi Studio.
import { ArrowDown, ArrowUp, BookOpen, Folder, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  cambiaRaccolta,
  creaRaccolta,
  eliminaRaccolta,
  mettiInRaccolta,
  scambia,
} from '../dati/azioni';
import { trova } from '../dati/catalogo';
import { db, ponte } from '../dati/stato';
import type { Contenuto, Raccolta } from '../dati/tipi';
import { linkInArrivo, linkLemma, statoInvio, ultimeRicevute } from '../ponte/contratto';
import { useVivo } from '../app/agganci';
import { avvisa, errore } from '../app/avvisi';
import { suona } from '../audio/suoni';
import { Dritta, Foglio, Foto, Scelte } from '../componenti/base';
import { Pezzo, Portata } from '../componenti/elenchi';

export function Raccolte() {
  const { id } = useParams();
  const vai = useNavigate();
  const [q, setQ] = useSearchParams();
  const scheda = q.get('vedi') ?? 'salvati';
  const [tag, setTag] = useState('');
  const [nuova, setNuova] = useState(false);
  const [modifica, setModifica] = useState(false);
  const raccolte = useVivo(() => db.raccolte.orderBy('ordine').toArray(), [], []);
  const voci = useVivo(() => db.vociRaccolte.toArray(), [], []);
  const salvati = useVivo(() => db.salvati.toArray(), [], []);
  const visti = useVivo(
    async () => {
      const p = await db.progressi.orderBy('aperto').reverse().limit(60).toArray();
      return (await Promise.all(p.map((x) => trova(x.id)))).filter((x): x is Contenuto => !!x);
    },
    [],
    [],
  );
  const per = new Map(salvati.map((s) => [s.id, s.contenuto]));
  const questa = raccolte.find((r) => r.id === id);
  const figlie = raccolte.filter(
    (r) =>
      (id ? r.padre === id : !r.padre || !raccolte.some((x) => x.id === r.padre)) &&
      (!tag || r.tag.includes(tag)),
  );
  const dentro = voci.filter((v) => v.raccolta === id).sort((a, b) => a.ordine - b.ordine);
  const tutti = [...new Set(raccolte.flatMap((r) => r.tag))].sort();
  if (id) {
    if (!questa) return <p className="vuoto grigio">Questa raccolta non c’è più.</p>;
    return (
      <div className="pagina">
        <header className="testata">
          <h1>{questa.nome}</h1>
          <button
            className="tondo"
            onClick={() => setNuova(true)}
            aria-label="Nuova raccolta qui dentro"
          >
            <FolderPlus aria-hidden />
          </button>
          <button
            className="tondo"
            onClick={() => setModifica(true)}
            aria-label="Modifica la raccolta"
          >
            <Pencil aria-hidden />
          </button>
        </header>
        {questa.tag.length > 0 && (
          <p className="blocco grigio" style={{ marginBottom: '1rem' }}>
            {questa.tag.join(', ')}
          </p>
        )}
        <Cartelle lista={figlie} voci={voci} per={per} />
        {dentro.length ? (
          <ul className="menu">
            {dentro.map((v, k) => {
              const c = per.get(v.contenuto);
              return (
                c && (
                  <li key={v.id}>
                    <Portata c={c} />
                    <div
                      className="riga"
                      style={{ justifyContent: 'flex-end', marginTop: '-0.6rem' }}
                    >
                      <button
                        className="tondo"
                        disabled={!k}
                        onClick={() => void scambia('vociRaccolte', v, dentro[k - 1])}
                        aria-label="Sposta su"
                      >
                        <ArrowUp aria-hidden />
                      </button>
                      <button
                        className="tondo"
                        disabled={k === dentro.length - 1}
                        onClick={() => void scambia('vociRaccolte', v, dentro[k + 1])}
                        aria-label="Sposta giù"
                      >
                        <ArrowDown aria-hidden />
                      </button>
                      <button
                        className="tondo"
                        onClick={() =>
                          void mettiInRaccolta(c, id, false).then(() =>
                            avvisa('Tolto dalla raccolta', {
                              nome: 'Annulla',
                              fai: () => void mettiInRaccolta(c, id, true),
                            }),
                          )
                        }
                        aria-label="Togli dalla raccolta"
                      >
                        <Trash2 aria-hidden />
                      </button>
                    </div>
                  </li>
                )
              );
            })}
          </ul>
        ) : (
          <p className="vuoto grigio">
            Tieni premuto un contenuto, ovunque nell’app, per metterlo qui.
          </p>
        )}
        {nuova && <NuovaRaccolta padre={id} chiudi={() => setNuova(false)} />}
        {modifica && (
          <Modifica r={questa} chiudi={() => setModifica(false)} via={() => vai('/raccolte')} />
        )}
      </div>
    );
  }
  return (
    <div className="pagina">
      <header className="testata">
        <h1>Raccolte</h1>
        <button className="tondo" onClick={() => setNuova(true)} aria-label="Nuova raccolta">
          <FolderPlus aria-hidden />
        </button>
      </header>
      <Dritta id="raccolte">
        I contenuti salvati restano qui anche quando escono dalle novità. I testi che aggiungi
        funzionano senza rete.
      </Dritta>
      <div className="blocco" style={{ marginBottom: '1.4rem' }}>
        <Scelte
          nome="Vista"
          scorre
          valori={[
            ['salvati', 'Salvati'],
            ['raccolte', 'Raccolte'],
            ['inviate', 'Inviate a Studio'],
            ['visti', 'Aperti di recente'],
          ]}
          valore={scheda}
          cambia={(v) => setQ({ vedi: v }, { replace: true })}
        />
      </div>
      {scheda === 'inviate' ? (
        <Inviate />
      ) : scheda === 'raccolte' ? (
        <>
          {tutti.length > 0 && (
            <div className="blocco" style={{ marginBottom: '1rem' }}>
              <Scelte
                nome="Tag"
                scorre
                valori={[['', 'Tutte'], ...tutti.map((t) => [t, t] as const)]}
                valore={tag}
                cambia={setTag}
              />
            </div>
          )}
          <Cartelle lista={figlie} voci={voci} per={per} />
          {!raccolte.length && (
            <div className="vuoto">
              <span className="segno" lang="zh">
                集
              </span>
              <p>Riunisci i contenuti per argomento, per umore o per lezione.</p>
              <button className="btn pieno" onClick={() => setNuova(true)}>
                Crea la prima raccolta
              </button>
            </div>
          )}
        </>
      ) : (
        <Muro
          lista={
            scheda === 'visti'
              ? visti
              : [...salvati]
                  .sort((a, b) => b.aggiornato.localeCompare(a.aggiornato))
                  .map((s) => s.contenuto)
          }
          vuoto={
            scheda === 'visti'
              ? 'Quello che apri comparirà qui.'
              : 'Tieni premuto un contenuto per salvarlo, oppure tocca il segnalibro mentre lo guardi.'
          }
        />
      )}
      {nuova && <NuovaRaccolta padre={null} chiudi={() => setNuova(false)} />}
    </div>
  );
}
function Muro({ lista, vuoto }: { lista: Contenuto[]; vuoto: string }) {
  if (!lista.length)
    return (
      <div className="vuoto">
        <span className="segno" lang="zh">
          藏
        </span>
        <p>{vuoto}</p>
        <Link className="btn giada" to="/scopri">
          Scopri qualcosa
        </Link>
      </div>
    );
  return (
    <div className="griglia">
      {lista.map((c) => (
        <Pezzo key={c.id} c={c} />
      ))}
    </div>
  );
}
function Cartelle({
  lista,
  voci,
  per,
}: {
  lista: Raccolta[];
  voci: { raccolta: string; contenuto: string }[];
  per: Map<string, Contenuto>;
}) {
  if (!lista.length) return null;
  return (
    <ul className="blocco elenco">
      {lista.map((r) => {
        const sue = voci.filter((v) => v.raccolta === r.id);
        const copertina = sue.map((v) => per.get(v.contenuto)).find((c) => c?.img);
        return (
          <li key={r.id}>
            <Link className="voce" to={`/raccolte/${r.id}`}>
              {copertina ? (
                <span style={{ width: '4.6rem' }}>
                  <Foto c={copertina} durata={false} />
                </span>
              ) : (
                <Folder aria-hidden />
              )}
              <span className="cresce">
                <b style={{ font: '560 1.2rem/1.2 var(--titoli)' }}>{r.nome}</b>
                <span className="grigio piccolo" style={{ display: 'block' }}>
                  {[`${sue.length} ${sue.length === 1 ? 'contenuto' : 'contenuti'}`, ...r.tag].join(
                    ', ',
                  )}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
function NuovaRaccolta({ padre, chiudi }: { padre: string | null; chiudi: () => void }) {
  const [nome, setNome] = useState('');
  return (
    <Foglio titolo="Nuova raccolta" chiudi={chiudi} centrato>
      <form
        className="pila"
        onSubmit={(e) => (
          e.preventDefault(),
          void creaRaccolta(nome, padre).then(() => (suona('salva'), chiudi()), errore)
        )}
      >
        <label className="campo">
          <span>Nome</span>
          <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <button className="btn pieno" disabled={!nome.trim()}>
          Crea
        </button>
      </form>
    </Foglio>
  );
}
function Modifica({ r, chiudi, via }: { r: Raccolta; chiudi: () => void; via: () => void }) {
  const [nome, setNome] = useState(r.nome);
  const [tag, setTag] = useState(r.tag.join(', '));
  const [sicuro, setSicuro] = useState(false);
  return (
    <Foglio titolo="Modifica" chiudi={chiudi} centrato>
      <form
        className="pila"
        onSubmit={(e) => {
          e.preventDefault();
          void cambiaRaccolta(r.id, {
            nome: nome.trim() || r.nome,
            tag: [
              ...new Set(
                tag
                  .split(',')
                  .map((x) => x.trim().toLowerCase())
                  .filter(Boolean),
              ),
            ],
          }).then(chiudi, errore);
        }}
      >
        <label className="campo">
          <span>Nome</span>
          <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="campo">
          <span>Tag, separati da virgole</span>
          <input
            type="text"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="viaggio, cucina"
          />
        </label>
        <button className="btn pieno">Salva</button>
        <button
          type="button"
          className="btn testo errore"
          onClick={() => (sicuro ? void eliminaRaccolta(r.id).then(via, errore) : setSicuro(true))}
        >
          <Trash2 aria-hidden />
          {sicuro
            ? 'Tocca ancora per eliminarla: i contenuti restano nei Salvati'
            : 'Elimina la raccolta'}
        </button>
      </form>
    </Foglio>
  );
}
export function Inviate() {
  const arrivi = useVivo(() => ponte.db.arrivi.orderBy('creatoIl').reverse().toArray(), [], []);
  const ricevute = useVivo(() => ponte.db.ricevute.toArray(), [], []);
  const m = ultimeRicevute(ricevute);
  if (!arrivi.length)
    return (
      <div className="vuoto">
        <span className="segno" lang="zh">
          寄
        </span>
        <p>Tocca una parola in un testo e mandala a Studio: qui vedrai che fine ha fatto.</p>
        <Link className="btn giada" to="/letture">
          Apri una lettura
        </Link>
      </div>
    );
  return (
    <div className="blocco pila">
      <a
        className="btn giada"
        href={linkInArrivo(`${import.meta.env.BASE_URL}raccolte?vedi=inviate`)}
      >
        <BookOpen aria-hidden />
        Rivedile in Hanzi Studio
      </a>
      <ul className="elenco">
        {arrivi.map((a) => {
          const lemma = m.get(a.id)?.lemmaId;
          const s = statoInvio(a.id, m);
          return (
            <li key={a.id}>
              <Link
                className="voce"
                to={
                  a.tipo === 'parola'
                    ? `/parola/${encodeURIComponent(a.zh)}`
                    : a.fonte.contenutoId
                      ? `/leggi/${encodeURIComponent(a.fonte.contenutoId)}?${new URLSearchParams({ ms: String(a.fonte.ms ?? 0), riga: String(a.fonte.riga ?? 0) })}`
                      : '/raccolte?vedi=inviate'
                }
              >
                <span className="cresce">
                  <span
                    className="titolo-zh"
                    lang="zh"
                    style={{ fontSize: a.tipo === 'parola' ? '1.5rem' : '1.1rem' }}
                  >
                    {a.zh}
                  </span>{' '}
                  <span className="py">{a.tipo === 'parola' ? a.pinyin : ''}</span>
                  <span className="grigio piccolo taglia1">
                    {[
                      new Date(a.creatoIl).toLocaleDateString('it-IT', {
                        day: 'numeric',
                        month: 'long',
                      }),
                      a.fonte.titolo,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
                <span className="stato">
                  {s === 'in arrivo' ? 'Da rivedere' : s === 'accettata' ? 'In Studio' : 'Scartata'}
                </span>
              </Link>
              {lemma && s === 'accettata' && (
                <a
                  className="btn testo"
                  href={linkLemma(lemma, `${import.meta.env.BASE_URL}raccolte?vedi=inviate`)}
                >
                  Scheda in Studio
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
