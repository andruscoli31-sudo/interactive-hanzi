// Percorso guidato sulle funzioni vere: avanza quando l'utente fa davvero la cosa richiesta.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cambia, useImpostazioni } from '../dati/stato';
import { catalogo } from '../dati/catalogo';
import { quando } from '../app/avvisi';
import type { Evento } from '../app/avvisi';
import { suona } from '../audio/suoni';

interface Passo {
  testo: string;
  fatto?: Evento | ((dove: string) => boolean);
  alto?: boolean;
  salta?: string;
}
const PASSI: Passo[] = [
  {
    testo: 'Cominciamo da una storia breve. Tocca «Apri la storia».',
    fatto: (d) => d.startsWith('/leggi/'),
  },
  {
    testo: 'Ogni parola si può toccare. Prova con una qualsiasi della storia.',
    fatto: 'parola',
    alto: true,
  },
  {
    testo:
      'Qui vedi pinyin e significato. Tocca «Manda a Hanzi Studio»: è il ponte tra le due app.',
    fatto: 'inviata',
    alto: true,
  },
  {
    testo:
      'Fatto! In Studio la trovi in Bozze, «In arrivo da Interactive». Ora chiudi la scheda e premi il pulsante grande in basso per farti leggere la storia da una voce sintetica.',
    fatto: 'riproduci',
    alto: true,
    salta: 'Più tardi',
  },
  {
    testo:
      'I due caratteri con la A mostrano la traduzione di una riga, quando la vuoi. Il manubrio apre dettato e ripetizione a voce.',
    alto: true,
    salta: 'Avanti',
  },
  {
    testo:
      'Torna in Sala e guarda in giro: tieni premuto un contenuto per metterlo in una raccolta. La Guida è sempre in Io.',
    salta: 'Ho finito',
  },
];
export function Percorso() {
  const { tutorial, livello } = useImpostazioni();
  const [k, setK] = useState(0);
  const { pathname } = useLocation();
  const vai = useNavigate();
  const attivo = tutorial === 'percorso';
  const p = PASSI[k];
  const avanti = () => {
    if (k === PASSI.length - 1) {
      cambia({ tutorial: 'fatto' });
      setK(0);
      suona('traguardo');
      vai('/');
    } else setK(k + 1);
  };
  useEffect(() => {
    if (!attivo || typeof p.fatto !== 'string') return;
    return quando((e) => e === p.fatto && setK((x) => (x === k ? k + 1 : x)));
  }, [attivo, k, p]);
  // L'apertura della storia si riconosce dall'indirizzo.
  if (attivo && typeof p.fatto === 'function' && p.fatto(pathname)) setK(k + 1);
  if (!attivo) return null;
  const storia = catalogo
    .get()
    .letture.filter((c) => c.tipo === 'lettura')
    .sort((a, b) => Math.abs(a.livello - livello) - Math.abs(b.livello - livello))[0];
  return (
    <div className={`passo${p.alto ? ' in-alto' : ''}`} role="status" aria-label="Percorso guidato">
      <p>{p.testo}</p>
      <div className="riga">
        {k === 0 && (
          <button
            className="btn pieno"
            onClick={() => vai(storia ? `/leggi/${storia.id}` : '/letture')}
          >
            Apri la storia
          </button>
        )}
        {p.salta && (
          <button className="btn pieno" onClick={avanti}>
            {p.salta}
          </button>
        )}
        <span style={{ flex: 1 }} className="piccolo">
          {k + 1} di {PASSI.length}
        </span>
        <button className="btn testo" onClick={() => (cambia({ tutorial: 'fatto' }), setK(0))}>
          Salta tutto
        </button>
      </div>
    </div>
  );
}
