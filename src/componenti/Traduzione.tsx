// «Copia per AI» e «Incolla risposta»: la traduzione italiana riga per riga, con anteprima degli errori.
import { ClipboardCopy, ClipboardPaste } from 'lucide-react';
import { useState } from 'react';
import { leggiRispostaAi, messaggioPerAi } from '../core/perAi';
import { aggiornaTesto, nudo } from '../dati/azioni';
import type { Contenuto, Testo } from '../dati/tipi';
import { avvisa, errore } from '../app/avvisi';
import { suona } from '../audio/suoni';
import { Foglio, Scelte } from './base';

const BLOCCO = 60;
export function Traduzione({
  c,
  testo,
  chiudi,
}: {
  c: Contenuto;
  testo: Testo;
  chiudi: () => void;
}) {
  const blocchi = Math.ceil(testo.righe.length / BLOCCO);
  const primo = Math.max(
    0,
    testo.righe.findIndex((r) => !r.it),
  );
  const [n, setN] = useState(Math.floor(primo / BLOCCO));
  const [risposta, setRisposta] = useState('');
  const da = n * BLOCCO;
  const righe = testo.righe.slice(da, da + BLOCCO);
  const esito = risposta.trim() ? leggiRispostaAi(risposta, testo.righe.length) : null;
  const buone = esito ? righe.filter((_, k) => esito.traduzioni.has(da + k)).length : 0;
  return (
    <Foglio titolo="Traduzione italiana" chiudi={chiudi}>
      <div className="pila">
        <p>
          Copia il messaggio, incollalo nell’AI che usi di solito e riporta qui la risposta. L’app
          non invia nulla da sola.
        </p>
        {blocchi > 1 && (
          <Scelte
            nome="Parte"
            valori={Array.from(
              { length: blocchi },
              (_, k) =>
                [
                  k,
                  `Righe ${k * BLOCCO + 1}–${Math.min(testo.righe.length, (k + 1) * BLOCCO)}`,
                ] as const,
            )}
            valore={n}
            cambia={setN}
          />
        )}
        <button
          className="btn giada"
          onClick={() =>
            void navigator.clipboard
              .writeText(
                messaggioPerAi(
                  nudo(c.titolo),
                  righe.map((r) => nudo(r.t)),
                  da,
                ),
              )
              .then(() => avvisa('Messaggio copiato'), errore)
          }
        >
          <ClipboardCopy aria-hidden />
          Copia per AI
        </button>
        <label className="campo">
          <span>Risposta dell’AI</span>
          <textarea
            value={risposta}
            onChange={(e) => setRisposta(e.target.value)}
            placeholder={`${da + 1}. …`}
          />
        </label>
        {esito?.errore && (
          <p className="errore" role="alert">
            {esito.errore}
          </p>
        )}
        {esito && !esito.errore && (
          <p role="status">
            {buone === righe.length
              ? `Tutte le ${buone} righe sono tradotte.`
              : `Trovate ${buone} righe su ${righe.length}: le altre restano senza traduzione.`}
          </p>
        )}
        <button
          className="btn pieno"
          disabled={!buone}
          onClick={() =>
            void aggiornaTesto({
              ...testo,
              righe: testo.righe.map((r, k) =>
                esito!.traduzioni.has(k) ? { ...r, it: esito!.traduzioni.get(k) } : r,
              ),
            }).then(() => {
              suona('salva');
              avvisa('Traduzione salvata');
              setRisposta('');
              if ((n + 1) * BLOCCO < testo.righe.length) setN(n + 1);
              else chiudi();
            }, errore)
          }
        >
          <ClipboardPaste aria-hidden />
          Usa questa traduzione
        </button>
      </div>
    </Foglio>
  );
}
