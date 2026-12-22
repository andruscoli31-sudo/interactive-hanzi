// Pezzi comuni: testo cinese con pinyin, immagini con riserva, fogli, interruttori, suggerimenti al primo uso.
import { ChevronDown, Circle, CircleCheck, CircleDashed, Leaf, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Parola } from '../core/annota';
import { orario } from '../core/sottotitoli';
import { toneOf } from '../core/pinyin';
import type { StatoParola } from '../core/livello';
import { nudo, pinyinDi } from '../dati/azioni';
import { cambia, useComuni, useImpostazioni } from '../dati/stato';
import { TIPI } from '../dati/tipi';
import type { Contenuto, Tipo } from '../dati/tipi';
import { useStati } from '../app/agganci';

export const NOMI_STATO: Record<StatoParola, string> = {
  consolidata: 'Consolidata',
  studio: 'In studio',
  bozza: 'In bozza',
  nuova: 'Nuova',
};
export function Stato({ s }: { s: StatoParola }) {
  const I = { consolidata: CircleCheck, studio: Leaf, bozza: CircleDashed, nuova: Circle }[s];
  return (
    <span className="stato">
      <I aria-hidden />
      {NOMI_STATO[s]}
      {s === 'nuova' ? '' : ' in Hanzi Studio'}
    </span>
  );
}

/** Testo cinese: parole toccabili, pinyin sopra secondo le impostazioni, stato in Studio con sottolineature diverse. */
export function Zh({
  parole,
  onParola,
  scelta,
  tuttoPinyin,
}: {
  parole: readonly Parola[];
  onParola?: (p: Parola, i: number) => void;
  scelta?: number | null;
  tuttoPinyin?: boolean;
}) {
  const { pinyin } = useComuni();
  const i = useImpostazioni();
  const stati = useStati();
  return (
    <span className={`zh${i.stati && onParola ? ' stati' : ''}`} lang="zh">
      {parole.map((p, k) => {
        if (!p.p.length) return <span key={k}>{p.t}</span>;
        const s = stati.get(p.t)?.stato ?? 'nuova';
        const mostra =
          pinyin &&
          (tuttoPinyin ||
            i.pinyin === 'sempre' ||
            (i.pinyin === 'nuove' && s !== 'consolidata' && s !== 'studio') ||
            scelta === k);
        const car = [...p.t];
        // Una sillaba per carattere solo quando i conti tornano (non con lettere latine o erhua).
        const pari = car.length === p.p.length;
        const corpo = mostra ? (
          pari ? (
            car.map((c, j) => (
              <ruby key={j} className={i.toni ? `tono${toneOf(p.p[j])}` : undefined}>
                {c}
                <rt>{p.p[j]}</rt>
              </ruby>
            ))
          ) : (
            <ruby>
              {p.t}
              <rt>{p.p.join('')}</rt>
            </ruby>
          )
        ) : (
          p.t
        );
        if (!onParola) return <span key={k}>{corpo}</span>;
        return (
          <span
            key={k}
            role="button"
            tabIndex={0}
            className={`parola p-${s}${scelta === k ? ' scelta-ora' : ''}`}
            aria-label={`${p.t}, ${p.p.join('')}, ${NOMI_STATO[s].toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              if (getSelection()?.isCollapsed ?? true) onParola(p, k);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onParola(p, k);
              }
            }}
          >
            {corpo}
          </span>
        );
      })}
    </span>
  );
}
/** Titolo di un contenuto negli elenchi, con una riga di pinyin quando il pinyin è acceso. */
export function Titolo({
  c,
  righe = 2,
  pinyin = true,
}: {
  c: Contenuto;
  righe?: 1 | 2;
  pinyin?: boolean;
}) {
  const comuni = useComuni();
  const py = comuni.pinyin && pinyin ? pinyinDi(c.titolo) : '';
  return (
    <>
      <span
        className={`titolo-zh taglia${righe}`}
        lang={c.titolo.some((p) => p.p.length) ? 'zh' : undefined}
      >
        {nudo(c.titolo)}
      </span>
      {py && <span className="py taglia1">{py}</span>}
    </>
  );
}
const SEGNI: Record<Tipo, string> = {
  video: '影',
  musica: '乐',
  podcast: '听',
  notizie: '闻',
  blog: '文',
  lettura: '读',
  poesia: '诗',
  chengyu: '成',
  classico: '经',
  testo: '字',
};
/** YouTube risponde con una piccola immagine grigia (120×90) quando la copertina manca. */
export const mancaYt = (i: HTMLImageElement): boolean =>
  i.naturalWidth === 120 && i.naturalHeight === 90;
export function Foto({ c, durata = true }: { c: Contenuto; durata?: boolean }) {
  const [rotta, setRotta] = useState(false);
  return (
    <span className="foto" style={{ display: 'grid' }}>
      <span className="segno" lang="zh" aria-hidden>
        {SEGNI[c.tipo]}
      </span>
      {c.img && !rotta && (
        <img
          className={c.img.includes('/hqdefault') ? 'fasce' : undefined}
          src={c.img}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setRotta(true)}
          onLoad={(e) => mancaYt(e.currentTarget) && setRotta(true)}
        />
      )}
      {durata && c.durata ? <span className="durata">{orario(c.durata * 1000)}</span> : null}
    </span>
  );
}
export const nomeTipo = (c: Contenuto): string => TIPI[c.tipo];

export function Foglio({
  titolo,
  chiudi,
  children,
  centrato,
}: {
  titolo: string;
  chiudi: () => void;
  children: ReactNode;
  centrato?: boolean;
}) {
  const r = useRef<HTMLDivElement>(null);
  const via = useRef(chiudi);
  useEffect(() => {
    via.current = chiudi;
  });
  useEffect(() => {
    const prima = document.activeElement as HTMLElement | null;
    r.current?.focus();
    const tasto = (e: KeyboardEvent) => {
      if (e.key === 'Escape') via.current();
      if (e.key !== 'Tab' || !r.current) return;
      const f = [
        ...r.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],input,select,textarea,[tabindex="0"],summary',
        ),
      ].filter((x) => x.offsetParent);
      if (!f.length) return;
      const [primo, ultimo] = [f[0], f[f.length - 1]];
      if (
        e.shiftKey &&
        (document.activeElement === primo || document.activeElement === r.current)
      ) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primo.focus();
      }
    };
    document.addEventListener('keydown', tasto);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', tasto);
      document.body.style.overflow = '';
      prima?.focus?.();
    };
  }, []);
  return (
    <>
      <div className="velo" onClick={chiudi} />
      <div
        className={`foglio${centrato ? ' centrato' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={titolo}
        tabIndex={-1}
        ref={r}
      >
        <div className="testa">
          <h2>{titolo}</h2>
          <button className="tondo" onClick={chiudi} aria-label="Chiudi">
            <X aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}
export function Interruttore({
  nome,
  aiuto,
  acceso,
  cambia: c,
}: {
  nome: string;
  aiuto?: string;
  acceso: boolean;
  cambia: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="interruttore"
      role="switch"
      aria-checked={acceso}
      onClick={() => c(!acceso)}
    >
      <span>
        <b style={{ fontWeight: 600 }}>{nome}</b>
        {aiuto && (
          <span className="grigio piccolo" style={{ display: 'block' }}>
            {aiuto}
          </span>
        )}
      </span>
      <i aria-hidden />
    </button>
  );
}
export function Scelte<T extends string | number>({
  nome,
  valori,
  valore,
  cambia: c,
  scorre,
}: {
  nome: string;
  valori: readonly (readonly [T, string])[];
  valore: T;
  cambia: (v: T) => void;
  scorre?: boolean;
}) {
  return (
    <div className={`scelte${scorre ? ' scorre' : ''}`} role="group" aria-label={nome}>
      {valori.map(([v, n]) => (
        <button
          key={v}
          type="button"
          className="scelta"
          aria-pressed={v === valore}
          onClick={() => c(v)}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
/** Suggerimento mostrato una volta sola, la prima volta che si apre una schermata. */
export function Dritta({ id, children }: { id: string; children: ReactNode }) {
  const i = useImpostazioni();
  if (i.visti.includes(id) || i.tutorial !== 'fatto') return null;
  return (
    <div className="dritta" role="note">
      <p>{children}</p>
      <button
        className="tondo"
        aria-label="Ho capito, chiudi il suggerimento"
        onClick={() => cambia({ visti: [...i.visti, id] })}
      >
        <X aria-hidden />
      </button>
    </div>
  );
}
export const Freccia = () => <ChevronDown aria-hidden />;
export function Caricamento({ testo = 'Un momento…' }: { testo?: string }) {
  return (
    <p className="vuoto grigio" role="status">
      {testo}
    </p>
  );
}
