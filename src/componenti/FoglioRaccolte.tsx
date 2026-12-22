// Foglio «Salva»: mette un contenuto nei Salvati e nelle raccolte, anche creandone una nuova.
import { Bookmark, BookmarkCheck, FolderPlus } from 'lucide-react';
import { useState } from 'react';
import { avvisa, errore } from '../app/avvisi';
import { useVivo } from '../app/agganci';
import { creaRaccolta, mettiInRaccolta, nudo, salva, togliSalvato } from '../dati/azioni';
import { db } from '../dati/stato';
import type { Contenuto } from '../dati/tipi';
import { suona } from '../audio/suoni';
import { Foglio, Interruttore } from './base';

export function FoglioRaccolte({ c, chiudi }: { c: Contenuto; chiudi: () => void }) {
  const raccolte = useVivo(() => db.raccolte.orderBy('ordine').toArray(), [], []);
  const dentro = useVivo(
    () => db.vociRaccolte.where('contenuto').equals(c.id).toArray(),
    [c.id],
    [],
  );
  const salvato = useVivo(() => db.salvati.get(c.id), [c.id], undefined);
  const [nome, setNome] = useState('');
  const nomi = new Map(raccolte.map((r) => [r.id, r]));
  const percorso = (id: string): string => {
    const r = nomi.get(id);
    const p = r?.padre && r.padre !== id ? nomi.get(r.padre) : undefined;
    return p ? `${p.nome} / ${r!.nome}` : (r?.nome ?? '');
  };
  return (
    <Foglio titolo="Salva" chiudi={chiudi}>
      <div className="pila">
        <p className="titolo-zh taglia2" lang="zh">
          {nudo(c.titolo)}
        </p>
        <button
          className={`btn largo ${salvato ? 'vuoto' : 'pieno'}`}
          onClick={() => {
            if (salvato) void togliSalvato(c.id).then(() => avvisa('Tolto dai Salvati'), errore);
            else void salva(c).then(() => (suona('salva'), avvisa('Salvato')), errore);
          }}
        >
          {salvato ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
          {salvato ? 'Togli dai Salvati' : 'Salva'}
        </button>
        {raccolte.map((r) => (
          <Interruttore
            key={r.id}
            nome={percorso(r.id)}
            acceso={dentro.some((d) => d.raccolta === r.id)}
            cambia={(v) => void mettiInRaccolta(c, r.id, v).then(() => v && suona('salva'), errore)}
          />
        ))}
        <form
          className="riga"
          onSubmit={(e) => {
            e.preventDefault();
            void creaRaccolta(nome).then(async (r) => {
              await mettiInRaccolta(c, r.id, true);
              setNome('');
              suona('salva');
              avvisa(`Salvato in «${r.nome}»`);
            }, errore);
          }}
        >
          <input
            type="text"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nuova raccolta"
            aria-label="Nome della nuova raccolta"
          />
          <button className="tondo" aria-label="Crea la raccolta e salva" disabled={!nome.trim()}>
            <FolderPlus aria-hidden />
          </button>
        </form>
      </div>
    </Foglio>
  );
}
