// Io: account, diario, aspetto, lettura, suoni, contenuti, profili e dati. Ogni impostazione agisce subito, con anteprima.
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CircleUser,
  Compass,
  Database,
  Eye,
  Gauge,
  House,
  Layers,
  PanelBottom,
  SlidersHorizontal,
  Volume2,
  Newspaper,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { nomeLivello } from '../core/livello';
import { esporta, importa } from '../dati/azioni';
import { catalogo } from '../dati/catalogo';
import {
  CARATTERI,
  COLORI,
  GRUPPI,
  PROFILI_PRONTI,
  SEZIONI,
  VOCI_BARRA,
  profiloDa,
} from '../dati/impostazioni';
import type { Impostazioni } from '../dati/impostazioni';
import {
  applicaProfilo,
  cambia,
  cambiaComuni,
  impostazioni,
  profili,
  ripristina,
  salvaProfili,
  useDeposito,
  useComuni,
  useImpostazioni,
} from '../dati/stato';
import { TEMI, TIPI } from '../dati/tipi';
import type { Tipo } from '../dati/tipi';
import { avvisa, errore } from '../app/avvisi';
import { preparaOffline } from '../app/offline';
import { chiaveVecchia, importaVecchio } from '../app/vecchioAccount';
import { volumeCambiato } from '../audio/player';
import { suona } from '../audio/suoni';
import { parla, puoParlare, vociCinesi } from '../audio/voce';
import { Account } from '../componenti/Account';
import { Freccia, Interruttore, Scelte, Zh } from '../componenti/base';
import { Settimana } from './Diario';
import { Fonti } from './Aggiungi';

const FRASE = [
  { t: '今天', p: ['jīn', 'tiān'] },
  { t: '我们', p: ['wǒ', 'men'] },
  { t: '去', p: ['qù'] },
  { t: '茶馆', p: ['chá', 'guǎn'] },
  { t: '喝茶', p: ['hē', 'chá'] },
  { t: '。', p: [] },
];

export function Campione() {
  return (
    <div className="campione">
      <Zh parole={FRASE} onParola={(p) => void parla(p.t)} />
      <p className="it">Oggi andiamo alla casa del tè.</p>
    </div>
  );
}
function Gruppo({
  icona,
  nome,
  chiavi,
  children,
  id,
}: {
  icona: ReactNode;
  nome: string;
  chiavi?: (keyof Impostazioni)[];
  children: ReactNode;
  id?: string;
}) {
  return (
    <details className="gruppo" id={id}>
      <summary>
        {icona}
        {nome}
        <Freccia />
      </summary>
      <div>
        {children}
        {chiavi && (
          <button
            className="btn testo"
            style={{ justifySelf: 'start' }}
            onClick={() => {
              const prima = impostazioni.get();
              ripristina(chiavi);
              avvisa(`${nome}: valori iniziali`, {
                nome: 'Annulla',
                fai: () =>
                  cambia(
                    Object.fromEntries(chiavi.map((k) => [k, prima[k]])) as Partial<Impostazioni>,
                  ),
              });
            }}
          >
            Ripristina
          </button>
        )}
      </div>
    </details>
  );
}
export function Cursore({
  nome,
  valore,
  min,
  max,
  passo = 1,
  cambia: c,
  fine,
  mostra,
}: {
  nome: string;
  valore: number;
  min: number;
  max: number;
  passo?: number;
  cambia: (v: number) => void;
  fine?: () => void;
  mostra?: (v: number) => string;
}) {
  return (
    <label className="campo">
      <span>
        {nome}: {mostra ? mostra(valore) : valore}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={passo}
        value={valore}
        onChange={(e) => c(Number(e.target.value))}
        onPointerUp={fine}
        onKeyUp={fine}
      />
    </label>
  );
}
function Ordine<T extends string>({
  tutte,
  attive,
  cambia: c,
  min = 0,
  max = 99,
  fisse = [],
}: {
  tutte: Record<T, string>;
  attive: T[];
  cambia: (v: T[]) => void;
  min?: number;
  max?: number;
  fisse?: T[];
}) {
  const spente = (Object.keys(tutte) as T[]).filter((k) => !attive.includes(k));
  const muovi = (k: number, d: number) => {
    const n = [...attive];
    [n[k], n[k + d]] = [n[k + d], n[k]];
    c(n);
  };
  return (
    <ul className="elenco">
      {attive.map((k, i) => (
        <li key={k} className="riga">
          <span className="cresce" style={{ flex: 1 }}>
            <Interruttore
              nome={tutte[k]}
              acceso
              cambia={() =>
                fisse.includes(k) || attive.length <= min
                  ? avvisa(
                      fisse.includes(k)
                        ? 'Questa resta: contiene le impostazioni'
                        : `Ne servono almeno ${min}`,
                    )
                  : c(attive.filter((x) => x !== k))
              }
            />
          </span>
          <button
            className="tondo"
            disabled={!i}
            onClick={() => muovi(i, -1)}
            aria-label={`Sposta su ${tutte[k]}`}
          >
            <ArrowUp aria-hidden />
          </button>
          <button
            className="tondo"
            disabled={i === attive.length - 1}
            onClick={() => muovi(i, 1)}
            aria-label={`Sposta giù ${tutte[k]}`}
          >
            <ArrowDown aria-hidden />
          </button>
        </li>
      ))}
      {spente.map((k) => (
        <li key={k}>
          <Interruttore
            nome={tutte[k]}
            acceso={false}
            cambia={() =>
              attive.length >= max
                ? avvisa(`Al massimo ${max}: prima togline una`)
                : c([...attive, k])
            }
          />
        </li>
      ))}
    </ul>
  );
}
/** Insegna e pulsante di ogni tema, come in colori.css (di giorno). */
const MOSTRA: Record<keyof typeof COLORI, [string, string]> = {
  giada: ['#1f6153', '#b14a21'],
  cobalto: ['#234a92', '#b14a21'],
  peonia: ['#9c2550', '#9a4a12'],
  prugna: ['#5b3585', '#b14a21'],
  terracotta: ['#93401c', '#1f6153'],
};
export function ScegliColore() {
  const i = useImpostazioni();
  return (
    <div className="riga avvolgi" role="radiogroup" aria-label="Colore" style={{ gap: '1rem' }}>
      {(Object.keys(COLORI) as (keyof typeof COLORI)[]).map((k) => (
        <button
          key={k}
          data-colore={k}
          className="gettone"
          role="radio"
          aria-checked={i.colore === k}
          aria-label={COLORI[k]}
          title={COLORI[k]}
          style={{
            background: `linear-gradient(135deg, ${MOSTRA[k][0]} 50%, ${MOSTRA[k][1]} 50%)`,
          }}
          onClick={() => (suona('tocco'), cambia({ colore: k }))}
        />
      ))}
    </div>
  );
}
export function ScegliInteressi() {
  const i = useImpostazioni();
  return (
    <div className="scelte" role="group" aria-label="Interessi">
      {Object.entries(TEMI).map(([k, n]) => (
        <button
          key={k}
          className="scelta"
          aria-pressed={i.interessi.includes(k)}
          onClick={() =>
            cambia({
              interessi: i.interessi.includes(k)
                ? i.interessi.filter((x) => x !== k)
                : [...i.interessi, k],
            })
          }
        >
          {n}
        </button>
      ))}
    </div>
  );
}
export const LIVELLI = [1, 2, 3, 4, 5, 6, 7].map((l) => [l, nomeLivello(l)] as const);
const TEMA = [
  ['system', 'Come il telefono'],
  ['light', 'Giorno'],
  ['dark', 'Sera'],
] as const;

export function Io() {
  const i = useImpostazioni();
  const c = useComuni();
  const cat = useDeposito(catalogo);
  const miei = useDeposito(profili);
  const [nome, setNome] = useState('');
  const [cercaFonte, setCercaFonte] = useState('');
  const [voci, setVoci] = useState(vociCinesi);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const f = () => setVoci(vociCinesi());
    speechSynthesis.addEventListener?.('voiceschanged', f);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', f);
  }, []);
  const fonti = [...cat.fonti.values()]
    .filter((f) => f.nome.toLowerCase().includes(cercaFonte.toLowerCase()))
    .sort(
      (a, b) =>
        Number(i.fontiSpente.includes(b.id)) - Number(i.fontiSpente.includes(a.id)) ||
        a.nome.localeCompare(b.nome),
    );
  return (
    <div className="pagina" style={{ maxWidth: '44rem' }}>
      <header className="testata">
        <h1>Io</h1>
        <a className="btn vuoto" href="/hanzi-studio/">
          <BookOpen aria-hidden />
          Hanzi Studio
        </a>
      </header>
      <div className="blocco">
        <Settimana />
        <div className="riga avvolgi">
          <Link className="btn testo" to="/io/diario">
            Apri il diario
          </Link>
          <Link className="btn testo" to="/raccolte?vedi=inviate">
            Parole inviate
          </Link>
          <Link className="btn testo" to="/guida">
            Guida
          </Link>
        </div>
      </div>
      <div className="blocco">
        <Gruppo icona={<CircleUser aria-hidden />} nome="Account e dispositivi" id="account">
          <Account />
          <Interruttore
            nome="Preferenze uguali nelle due app"
            aiuto="Tema, pinyin, dimensione del testo e obiettivo del giorno"
            acceso={c.insieme}
            cambia={(v) => cambiaComuni({ insieme: v })}
          />
        </Gruppo>
        <Gruppo icona={<Layers aria-hidden />} nome="Profili">
          <p>Un profilo cambia in un tocco lettura, player, aspetto e Sala.</p>
          <div className="scelte">
            {[...PROFILI_PRONTI, ...miei].map((p) => (
              <button
                key={p.nome}
                className="scelta"
                onClick={() => {
                  const prima = profiloDa('prima', impostazioni.get());
                  applicaProfilo(p);
                  suona('apri');
                  avvisa(`Profilo «${p.nome}»`, {
                    nome: 'Annulla',
                    fai: () => applicaProfilo(prima),
                  });
                }}
              >
                {p.nome}
              </button>
            ))}
          </div>
          <form
            className="riga"
            onSubmit={(e) => (
              e.preventDefault(),
              salvaProfili([
                ...miei.filter((p) => p.nome !== nome.trim()),
                profiloDa(nome.trim(), i),
              ]),
              setNome(''),
              suona('salva'),
              avvisa('Profilo salvato')
            )}
          >
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome del profilo"
              aria-label="Nome del profilo"
            />
            <button className="btn giada" disabled={!nome.trim()}>
              Salva
            </button>
          </form>
          {miei.length > 0 && (
            <ul className="elenco">
              {miei.map((p) => (
                <li key={p.nome} className="voce">
                  <span className="cresce">{p.nome}</span>
                  <button
                    className="btn testo"
                    onClick={() => (
                      salvaProfili(miei.filter((x) => x !== p)),
                      avvisa('Profilo tolto', {
                        nome: 'Annulla',
                        fai: () => salvaProfili([...profili.get(), p]),
                      })
                    )}
                  >
                    Togli
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Gruppo>
        <Gruppo icona={<Eye aria-hidden />} nome="Aspetto" chiavi={GRUPPI.aspetto}>
          <Campione />
          <Scelte
            nome="Tema"
            valori={TEMA}
            valore={c.tema}
            cambia={(v) => cambiaComuni({ tema: v })}
          />
          <ScegliColore />
          <Scelte
            nome="Carattere cinese"
            valori={Object.entries(CARATTERI) as [keyof typeof CARATTERI, string][]}
            valore={i.carattere}
            cambia={(v) => cambia({ carattere: v })}
          />
          <Cursore
            nome="Caratteri cinesi"
            valore={i.corpo}
            min={18}
            max={42}
            cambia={(v) => cambia({ corpo: v })}
            mostra={(v) => `${v} punti`}
          />
          <Cursore
            nome="Spazio tra le righe"
            valore={i.interlinea}
            min={1.2}
            max={2.2}
            passo={0.1}
            cambia={(v) => cambia({ interlinea: v })}
            mostra={(v) => v.toFixed(1).replace('.', ',')}
          />
          <Cursore
            nome="Testo dell’app"
            valore={c.testo}
            min={80}
            max={150}
            passo={5}
            cambia={(v) => cambiaComuni({ testo: v })}
            mostra={(v) => `${v}%`}
          />
          <Scelte
            nome="Densità"
            valori={[
              ['ariosa', 'Ariosa'],
              ['raccolta', 'Raccolta'],
            ]}
            valore={i.densita}
            cambia={(v) => cambia({ densita: v })}
          />
          <Interruttore
            nome="Animazioni"
            acceso={i.animazioni}
            cambia={(v) => cambia({ animazioni: v })}
          />
        </Gruppo>
        <Gruppo icona={<SlidersHorizontal aria-hidden />} nome="Lettura" chiavi={GRUPPI.lettura}>
          <Campione />
          <Interruttore
            nome="Pinyin"
            aiuto="Lo accendi e spegni anche dal lettore, con il pulsante pīn"
            acceso={c.pinyin}
            cambia={(v) => cambiaComuni({ pinyin: v })}
          />
          <Scelte
            nome="Quando mostrare il pinyin"
            valori={[
              ['sempre', 'Su tutto'],
              ['nuove', 'Solo sulle parole nuove'],
              ['tocco', 'Solo sulla parola toccata'],
            ]}
            valore={i.pinyin}
            cambia={(v) => cambia({ pinyin: v })}
          />
          <Interruttore nome="Colora i toni" acceso={i.toni} cambia={(v) => cambia({ toni: v })} />
          <Interruttore
            nome="Segna a che punto sono le parole in Studio"
            aiuto="Continua: in studio. Tratteggiata: in bozza. Puntinata: nuova"
            acceso={i.stati}
            cambia={(v) => cambia({ stati: v })}
          />
          <Scelte
            nome="Traduzione"
            valori={[
              ['nascosta', 'Nascosta'],
              ['tocco', 'Quando la chiedo'],
              ['sempre', 'Sempre'],
            ]}
            valore={i.traduzione}
            cambia={(v) => cambia({ traduzione: v })}
          />
        </Gruppo>
        <Gruppo icona={<Gauge aria-hidden />} nome="Ascolto" chiavi={GRUPPI.player}>
          <Cursore
            nome="Velocità di partenza"
            valore={i.velocita}
            min={0.5}
            max={2}
            passo={0.05}
            cambia={(v) => cambia({ velocita: v })}
            mostra={(v) => `${v.toFixed(2).replace('.', ',')}×`}
          />
          <Cursore
            nome="Salto avanti e indietro"
            valore={i.salto}
            min={2}
            max={30}
            cambia={(v) => cambia({ salto: v })}
            mostra={(v) => `${v} secondi`}
          />
          <Cursore
            nome="Quante volte ripetere una frase"
            valore={i.ripeti}
            min={1}
            max={10}
            cambia={(v) => cambia({ ripeti: v })}
          />
          <Cursore
            nome="Tempo per ripetere a voce"
            valore={i.pausa}
            min={0.5}
            max={5}
            passo={0.5}
            cambia={(v) => cambia({ pausa: v })}
            mostra={(v) => `${String(v).replace('.', ',')} volte la frase`}
          />
          <Interruttore
            nome="Segui la riga mentre ascolti"
            acceso={i.segui}
            cambia={(v) => cambia({ segui: v })}
          />
        </Gruppo>
        <Gruppo icona={<Volume2 aria-hidden />} nome="Suoni e voce" chiavi={GRUPPI.suoni}>
          <Interruttore
            nome="Suoni dell’app"
            aiuto="Porcellana, corda e campana, creati per questa app"
            acceso={i.suoni}
            cambia={(v) => (cambia({ suoni: v }), v && suona('salva'))}
          />
          <Cursore
            nome="Volume dei suoni"
            valore={i.volInterfaccia}
            min={0}
            max={100}
            passo={5}
            cambia={(v) => cambia({ volInterfaccia: v })}
            fine={() => suona('invia')}
            mostra={(v) => `${v}%`}
          />
          <Cursore
            nome="Volume di video e podcast"
            valore={i.volMedia}
            min={0}
            max={100}
            passo={5}
            cambia={(v) => (cambia({ volMedia: v }), volumeCambiato())}
            mostra={(v) => `${v}%`}
          />
          <Cursore
            nome="Volume della voce sintetica"
            valore={i.volVoce}
            min={0}
            max={100}
            passo={5}
            cambia={(v) => cambia({ volVoce: v })}
            fine={() => void parla('你好')}
            mostra={(v) => `${v}%`}
          />
          <Cursore
            nome="Velocità della voce sintetica"
            valore={i.velVoce}
            min={0.5}
            max={1.3}
            passo={0.05}
            cambia={(v) => cambia({ velVoce: v })}
            fine={() => void parla('今天我们去茶馆喝茶。')}
            mostra={(v) => `${v.toFixed(2).replace('.', ',')}×`}
          />
          {voci.length > 1 && (
            <label className="campo">
              <span>Voce</span>
              <select
                value={i.voce}
                onChange={(e) => (cambia({ voce: e.target.value }), void parla('你好'))}
              >
                <option value="">Scelta dal dispositivo</option>
                {voci.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(!puoParlare() || !voci.length) && (
            <p className="grigio piccolo">
              Se non senti la voce, installa il cinese nelle impostazioni del telefono, alla voce
              «Sintesi vocale» o «Contenuto letto ad alta voce».
            </p>
          )}
        </Gruppo>
        <Gruppo
          icona={<Compass aria-hidden />}
          nome="Livello e interessi"
          chiavi={['livello', 'interessi', 'soloLivello']}
        >
          <Scelte
            nome="Livello"
            valori={LIVELLI}
            valore={Math.min(7, i.livello)}
            cambia={(v) => cambia({ livello: v })}
          />
          <Interruttore
            nome="Mostra solo contenuti vicini al mio livello"
            acceso={i.soloLivello}
            cambia={(v) => cambia({ soloLivello: v })}
          />
          <ScegliInteressi />
        </Gruppo>
        <Gruppo icona={<Newspaper aria-hidden />} nome="Fonti" chiavi={['tipi', 'fontiSpente']}>
          <div className="scelte" role="group" aria-label="Tipi di contenuto">
            {(Object.keys(TIPI) as Tipo[])
              .filter((t) => t !== 'testo')
              .map((t) => (
                <button
                  key={t}
                  className="scelta"
                  aria-pressed={i.tipi.includes(t)}
                  onClick={() =>
                    cambia({
                      tipi: i.tipi.includes(t) ? i.tipi.filter((x) => x !== t) : [...i.tipi, t],
                    })
                  }
                >
                  {TIPI[t]}
                </button>
              ))}
          </div>
          <h3>Le tue fonti</h3>
          <Fonti />
          <h3>Fonti dell’app</h3>
          <input
            type="search"
            aria-label="Cerca una fonte"
            placeholder="Cerca tra le fonti"
            value={cercaFonte}
            onChange={(e) => setCercaFonte(e.target.value)}
          />
          <ul className="elenco">
            {fonti.slice(0, cercaFonte ? 60 : 12).map((f) => (
              <li key={f.id}>
                <Interruttore
                  nome={f.nome}
                  aiuto={[TIPI[f.tipo], TEMI[f.tema], f.orientamento].filter(Boolean).join(', ')}
                  acceso={!i.fontiSpente.includes(f.id)}
                  cambia={(v) =>
                    cambia({
                      fontiSpente: v
                        ? i.fontiSpente.filter((x) => x !== f.id)
                        : [...i.fontiSpente, f.id],
                    })
                  }
                />
              </li>
            ))}
          </ul>
          {!cercaFonte && fonti.length > 12 && (
            <p className="grigio piccolo">
              Ce ne sono altre {fonti.length - 12}: cercale per nome.
            </p>
          )}
        </Gruppo>
        <Gruppo icona={<House aria-hidden />} nome="Che cosa c’è nella Sala" chiavi={GRUPPI.home}>
          <Ordine tutte={SEZIONI} attive={i.home} cambia={(v) => cambia({ home: v })} min={1} />
        </Gruppo>
        <Gruppo icona={<PanelBottom aria-hidden />} nome="Barra in basso" chiavi={GRUPPI.barra}>
          <p>Da tre a cinque voci.</p>
          <Ordine
            tutte={VOCI_BARRA}
            attive={i.barra}
            cambia={(v) => cambia({ barra: v })}
            min={3}
            max={5}
            fisse={['io']}
          />
        </Gruppo>
        <Gruppo icona={<Database aria-hidden />} nome="Dati e uso senza rete" id="dati">
          <Dati />
        </Gruppo>
      </div>
      <p className="blocco grigio piccolo">
        Interactive Hanzi {__VERSIONE__}. <Link to="/guida#licenze">Fonti e licenze</Link>
      </p>
    </div>
  );
}
function Dati() {
  const [lavoro, setLavoro] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [chiave, setChiave] = useState(chiaveVecchia);
  return (
    <>
      <button
        className="btn giada"
        disabled={!!lavoro}
        onClick={() => (
          setLavoro('offline'),
          void preparaOffline()
            .then(() => avvisa('Dizionario, letture e caratteri sono sul dispositivo'), errore)
            .finally(() => setLavoro(''))
        )}
      >
        {lavoro === 'offline' ? 'Scarico…' : 'Prepara per l’uso senza rete'}
      </button>
      <button
        className="btn vuoto"
        onClick={() =>
          void esporta().then((t) => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([t], { type: 'application/json' }));
            a.download = `interactive-hanzi-copia-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          }, errore)
        }
      >
        Scarica una copia dei miei dati
      </button>
      <label className="btn vuoto">
        Importa una copia, anche della versione 1
        <input
          type="file"
          accept="application/json,.json"
          className="solo-voce"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f)
              void f
                .text()
                .then(importa)
                .then((n) => avvisa(`${n} elementi importati`), errore);
          }}
        />
      </label>
      <details>
        <summary style={{ minHeight: '2.75rem', cursor: 'pointer' }}>
          Importa dal vecchio account di Interactive
        </summary>
        <form
          className="pila"
          onSubmit={(e) => {
            e.preventDefault();
            setLavoro('vecchio');
            void importaVecchio(email, password, chiave)
              .then(
                (n) => (
                  setPassword(''),
                  avvisa(n ? `${n} elementi importati` : 'Il vecchio account è vuoto')
                ),
                errore,
              )
              .finally(() => setLavoro(''));
          }}
        >
          <p className="piccolo">
            Serve solo se usavi l’accesso della versione 1. L’app legge i dati e non cambia nulla
            nel vecchio progetto. La password non viene salvata.
          </p>
          <label className="campo">
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
          <label className="campo">
            <span>Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          <label className="campo">
            <span>Chiave pubblica del vecchio progetto</span>
            <input
              type="text"
              required
              value={chiave}
              onChange={(e) => setChiave(e.target.value)}
            />
          </label>
          <button className="btn giada" disabled={!!lavoro}>
            {lavoro === 'vecchio' ? 'Leggo…' : 'Importa'}
          </button>
        </form>
      </details>
    </>
  );
}
