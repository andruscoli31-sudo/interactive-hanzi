// Accesso con lo stesso account di Hanzi Studio e stato della sincronizzazione, con parole semplici.
import { CloudCheck, LogIn, Mail, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useDeposito } from '../dati/stato';
import { entraConEmail, entraConGoogle, esci, sessione } from '../app/accesso';
import { cambiaAccount, sincro, sincronizza } from '../app/sincro';
import { avvisa, errore } from '../app/avvisi';

export function Account({ breve }: { breve?: boolean }) {
  const s = useDeposito(sessione);
  const n = useDeposito(sincro);
  const [email, setEmail] = useState('');
  const [mandata, setMandata] = useState(false);
  const [lavoro, setLavoro] = useState(false);
  if (s === undefined) return <p className="grigio">Controllo l’accesso…</p>;
  if (!s)
    return (
      <div className="pila">
        {!breve && (
          <p>
            È lo stesso account di Hanzi Studio: se entri in una app, sei dentro anche nell’altra.
            Senza account tutto funziona, ma resta solo su questo dispositivo.
          </p>
        )}
        <button className="btn giada largo" onClick={() => void entraConGoogle().catch(errore)}>
          <LogIn aria-hidden />
          Entra con Google
        </button>
        {mandata ? (
          <p role="status">Ti ho mandato un link: aprilo su questo dispositivo e sei dentro.</p>
        ) : (
          <form
            className="riga"
            onSubmit={(e) => {
              e.preventDefault();
              setLavoro(true);
              void entraConEmail(email)
                .then(() => setMandata(true), errore)
                .finally(() => setLavoro(false));
            }}
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="La tua email"
              aria-label="La tua email"
              autoComplete="email"
            />
            <button
              className="tondo"
              aria-label="Mandami il link per entrare"
              disabled={lavoro || !email}
            >
              <Mail aria-hidden />
            </button>
          </form>
        )}
      </div>
    );
  const testo: Record<typeof n.fase, string> = {
    spenta: 'Pronta.',
    'in corso': 'Aggiorno i tuoi dispositivi…',
    fatta: 'I tuoi dispositivi sono allineati.',
    offline: 'Senza rete: riprendo da sola quando torna.',
    server:
      'Manca un passaggio nel tuo pannello Supabase: lo trovi spiegato in DA_FARE_ANDREA.md. Intanto i dati restano al sicuro qui.',
    'altro-utente': 'Su questo dispositivo ci sono i dati di un altro account.',
    eliminazioni:
      'Mancano molti dati rispetto all’ultima volta. Mi sono fermata per non cancellarli dagli altri dispositivi.',
    errore: `Non è riuscita${n.dettaglio ? `: ${n.dettaglio}` : ''}. Riprovo da sola.`,
  };
  return (
    <div className="pila">
      <p className="riga">
        <CloudCheck aria-hidden />
        <span className="cresce" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <b>{s.user.email}</b>
          <span className="grigio piccolo" style={{ display: 'block' }} role="status">
            {testo[n.fase]}
            {n.ultima &&
              ` Ultima volta: ${new Date(n.ultima).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`}
          </span>
        </span>
      </p>
      <div className="riga avvolgi">
        <button
          className="btn vuoto"
          disabled={n.fase === 'in corso'}
          onClick={() => void sincronizza()}
        >
          <RefreshCw aria-hidden />
          Sincronizza ora
        </button>
        {n.fase === 'altro-utente' && (
          <button className="btn giada" onClick={() => void cambiaAccount()}>
            Unisci questi dati al mio account
          </button>
        )}
        {n.fase === 'eliminazioni' && (
          <button className="btn testo errore" onClick={() => void sincronizza(true)}>
            Li ho cancellati io, conferma
          </button>
        )}
        <button
          className="btn testo"
          onClick={() => void esci().then(() => avvisa('Sei uscito da questo dispositivo'), errore)}
        >
          Esci
        </button>
      </div>
    </div>
  );
}
