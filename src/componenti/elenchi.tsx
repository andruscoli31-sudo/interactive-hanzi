// Collegamenti ai contenuti e pressione lunga per salvarli in una raccolta.
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { Contenuto } from '../dati/tipi';
import { nudo } from '../dati/azioni';
import { crea, useComuni } from '../dati/stato';
import { nomeLivello } from '../core/livello';
import { orario } from '../core/sottotitoli';
import { Foto, Titolo, nomeTipo } from './base';

/** Contenuto di cui si sta scegliendo la raccolta. */
export const daRaccogliere = crea<Contenuto | null>(null);

export function VaiA({
  c,
  className,
  children,
  punto,
}: {
  c: Contenuto;
  className?: string;
  children: ReactNode;
  punto?: { ms?: number; riga?: number };
}) {
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lungo = useRef(false);
  const l = useLocation();
  const q = new URLSearchParams();
  if (punto?.ms) q.set('ms', String(Math.round(punto.ms)));
  if (punto?.riga) q.set('riga', String(punto.riga));
  const ferma = () => clearTimeout(t.current);
  return (
    <Link
      to={`/leggi/${encodeURIComponent(c.id)}${q.size ? `?${q}` : ''}`}
      state={{ da: l.pathname + l.search }}
      className={className}
      aria-label={`${nudo(c.titolo)}, ${nomeTipo(c)}, ${c.editore}`}
      onPointerDown={() => {
        lungo.current = false;
        t.current = setTimeout(() => {
          lungo.current = true;
          navigator.vibrate?.(12);
          daRaccogliere.set(c);
        }, 550);
      }}
      onPointerUp={ferma}
      onPointerCancel={ferma}
      onPointerLeave={ferma}
      onContextMenu={(e) => {
        e.preventDefault();
        ferma();
        lungo.current = true;
        daRaccogliere.set(c);
      }}
      onClick={(e) => {
        if (lungo.current) e.preventDefault();
        lungo.current = false;
      }}
    >
      {children}
    </Link>
  );
}
export function Pezzo({ c }: { c: Contenuto }) {
  return (
    <VaiA c={c} className="pezzo">
      <Foto c={c} />
      <Titolo c={c} />
      <span className="grigio piccolo taglia1">{c.editore}</span>
    </VaiA>
  );
}
export function Portata({
  c,
  percento,
  motivo,
}: {
  c: Contenuto;
  percento?: number;
  motivo?: string;
}) {
  return (
    <VaiA c={c} className="portata">
      <Foto c={c} durata={false} />
      <span style={{ minWidth: 0 }}>
        <Titolo c={c} pinyin={!motivo} />
        <span className="grigio piccolo taglia2">{motivo ?? c.editore}</span>
      </span>
      <span className="prezzo">
        {percento !== undefined && percento > 0
          ? `${percento}%`
          : c.durata
            ? orario(c.durata * 1000)
            : c.livello
              ? c.livello
              : ''}
        <small>
          {percento !== undefined && percento > 0
            ? 'parole note'
            : c.durata
              ? ''
              : c.livello
                ? 'livello HSK'
                : ''}
        </small>
      </span>
    </VaiA>
  );
}
export function Dorso({ c, note }: { c: Contenuto; note?: string }) {
  const { pinyin } = useComuni();
  return (
    <VaiA c={c} className="dorso">
      <span>
        <Titolo c={c} pinyin={pinyin} />
      </span>
      <span>
        <span className="taglia2" style={{ fontWeight: 600 }}>
          {c.titoloIt}
        </span>
        <span className="grigio piccolo">{note ?? nomeLivello(c.livello)}</span>
      </span>
    </VaiA>
  );
}
