// Aggiungi: un link (anche da «Condividi» di Android), un testo proprio o una fonte RSS.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { riconosci } from '../core/indirizzi';
import { hasZh } from '../core/pinyin';
import { nudo, salva, salvaTesto } from '../dati/azioni';
import {
  aggiornaFonte,
  catalogo,
  completa,
  contenutoMio,
  contenutoVideo,
  ricorda,
  scaricaFeed,
} from '../dati/catalogo';
import { db, useDeposito } from '../dati/stato';
import { TEMI } from '../dati/tipi';
import type { Contenuto, Fonte, Tipo } from '../dati/tipi';
import { nuovoId } from '../ponte/deposito';
import { avvisa, errore } from '../app/avvisi';
import { suona } from '../audio/suoni';
import { Scelte } from '../componenti/base';
import { useVivo } from '../app/agganci';

const chiave = (s: string) => {
  let h = 5381;
  for (const c of s) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
};
export async function daLink(
  testo: string,
  titolo = '',
): Promise<{ c: Contenuto; ms: number } | null> {
  const r = riconosci(testo);
  if (!r) return null;
  let ms = 0;
  let c: Contenuto;
  if (r.tipo === 'youtube') {
    ms = r.ms;
    // Titolo e canale dal servizio oEmbed ufficiale di YouTube.
    const d = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${r.id}`)}`,
      { signal: AbortSignal.timeout(8000) },
    )
      .then((x) => (x.ok ? (x.json() as Promise<{ title: string; author_name: string }>) : null))
      .catch(() => null);
    c = contenutoVideo(r.id, d?.title ?? titolo, d?.author_name);
  } else if (r.tipo === 'bilibili')
    c = {
      ...contenutoMio({ id: `bili-${r.id}`, tipo: 'video' }, titolo || 'Video di Bilibili'),
      bili: r.id,
      editore: 'Bilibili',
      url: `https://www.bilibili.com/video/${r.id}`,
    };
  else {
    const h = new URL(r.url).hostname.replace(/^www\./, '');
    c = {
      ...contenutoMio(
        { id: `m-${chiave(r.url)}`, tipo: r.tipo === 'audio' ? 'podcast' : 'blog' },
        titolo || h,
      ),
      url: r.url,
      editore: h,
      audio: r.tipo === 'audio' ? r.url : null,
    };
  }
  c = await completa(c).catch(() => c);
  return { c, ms };
}

export function Aggiungi() {
  const [q] = useSearchParams();
  const vai = useNavigate();
  const condiviso = [q.get('link'), q.get('testo')].filter(Boolean).join('\n');
  const [cosa, setCosa] = useState<'link' | 'testo' | 'fonte'>(
    condiviso && !riconosci(condiviso) && hasZh(condiviso) ? 'testo' : 'link',
  );
  const [t, setT] = useState(condiviso);
  const [titolo, setTitolo] = useState(q.get('titolo') ?? '');
  const [lavoro, setLavoro] = useState(false);
  const fatto = useRef(false);
  const apri = async (testo: string, nome: string) => {
    setLavoro(true);
    try {
      const x = await daLink(testo, nome);
      if (!x) throw new Error('Qui non c’è un link valido. Deve iniziare con https://');
      await ricorda(x.c);
      await salva(x.c);
      suona('salva');
      vai(`/leggi/${encodeURIComponent(x.c.id)}${x.ms ? `?ms=${x.ms}` : ''}`, { replace: true });
    } catch (e) {
      errore(e);
      setLavoro(false);
    }
  };
  useEffect(() => {
    if (fatto.current || !condiviso || !riconosci(condiviso)) return;
    fatto.current = true;
    void apri(condiviso, q.get('titolo') ?? '');
  });
  const testo = async () => {
    setLavoro(true);
    try {
      const id = `t-${nuovoId()}`;
      const n = await salvaTesto(id, t, 'incollato');
      const c = await completa(
        contenutoMio({ id, tipo: 'testo' }, titolo.trim() || nudo(n.righe[0].t).slice(0, 24)),
      );
      await salva({
        ...c,
        estratto: n.righe.slice(0, 2).flatMap((r) => r.t),
        editore: 'Testo mio',
      });
      suona('salva');
      vai(`/leggi/${id}`, { replace: true });
    } catch (e) {
      errore(e);
      setLavoro(false);
    }
  };
  return (
    <div className="pagina" style={{ maxWidth: '44rem' }}>
      <header className="testata">
        <h1>Aggiungi</h1>
      </header>
      <div className="blocco pila">
        <Scelte
          nome="Che cosa"
          valori={[
            ['link', 'Un link'],
            ['testo', 'Un testo'],
            ['fonte', 'Una fonte'],
          ]}
          valore={cosa}
          cambia={setCosa}
        />
        {cosa === 'link' && (
          <form className="pila" onSubmit={(e) => (e.preventDefault(), void apri(t, titolo))}>
            <label className="campo">
              <span>Link di YouTube, Bilibili, un articolo o un audio</span>
              <input
                type="text"
                inputMode="url"
                value={t}
                onChange={(e) => setT(e.target.value)}
                placeholder="https://"
              />
            </label>
            <button className="btn pieno" disabled={lavoro || !t.trim()}>
              {lavoro ? 'Apro…' : 'Apri qui'}
            </button>
            <p className="grigio piccolo">
              Da Android puoi anche usare «Condividi» in qualsiasi app e scegliere Interactive
              Hanzi.
            </p>
          </form>
        )}
        {cosa === 'testo' && (
          <form className="pila" onSubmit={(e) => (e.preventDefault(), void testo())}>
            <label className="campo">
              <span>Titolo, se vuoi</span>
              <input type="text" value={titolo} onChange={(e) => setTitolo(e.target.value)} />
            </label>
            <label className="campo">
              <span>Testo in cinese</span>
              <textarea
                lang="zh"
                value={t}
                onChange={(e) => setT(e.target.value)}
                style={{ minHeight: '14rem' }}
              />
            </label>
            <button className="btn pieno" disabled={lavoro || !t.trim()}>
              {lavoro ? 'Preparo le parole…' : 'Leggi qui'}
            </button>
          </form>
        )}
        {cosa === 'fonte' && <Fonti />}
      </div>
    </div>
  );
}
export function Fonti() {
  const mie = useVivo(() => db.fonti.toArray(), [], []);
  const [url, setUrl] = useState('');
  const [tema, setTema] = useState('vita');
  const [tipo, setTipo] = useState<Tipo>('blog');
  const [lavoro, setLavoro] = useState(false);
  const conteggio = useDeposito(catalogo).mie;
  const aggiungi = async () => {
    setLavoro(true);
    try {
      const u = new URL(/^https?:/.test(url.trim()) ? url.trim() : `https://${url.trim()}`).href;
      if (mie.some((f) => f.feed === u)) throw new Error('Questa fonte c’è già.');
      const f = await scaricaFeed(u);
      const nuova: Fonte & { aggiornato: string } = {
        id: `mia-${nuovoId()}`,
        nome: f.nome,
        tipo: f.voci.some((v) => v.audio) ? 'podcast' : tipo,
        tema,
        feed: u,
        sito: u,
        editore: f.nome,
        mia: true,
        aggiornato: new Date().toISOString(),
      };
      await db.fonti.put(nuova);
      const n = await aggiornaFonte(nuova);
      suona('salva');
      avvisa(`${f.nome}: ${n} contenuti`);
      setUrl('');
    } catch (e) {
      errore(e instanceof TypeError ? new Error('L’indirizzo non è valido.') : e);
    } finally {
      setLavoro(false);
    }
  };
  return (
    <div className="pila">
      <form className="pila" onSubmit={(e) => (e.preventDefault(), void aggiungi())}>
        <label className="campo">
          <span>Indirizzo RSS di un sito, un blog, un podcast</span>
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…/feed"
          />
        </label>
        <div className="riga">
          <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
            <option value="blog">Articoli</option>
            <option value="notizie">Notizie</option>
            <option value="podcast">Podcast</option>
          </select>
          <select aria-label="Argomento" value={tema} onChange={(e) => setTema(e.target.value)}>
            {Object.entries(TEMI).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <button className="btn pieno" disabled={lavoro || !url.trim()}>
          {lavoro ? 'Controllo la fonte…' : 'Aggiungi la fonte'}
        </button>
      </form>
      <ul className="elenco">
        {mie.map((f) => (
          <li key={f.id} className="voce">
            <span className="cresce">
              <b>{f.nome}</b>
              <span className="grigio piccolo" style={{ display: 'block' }}>
                {conteggio.filter((c) => c.fonteId === f.id).length} contenuti
              </span>
            </span>
            <button
              className="btn testo"
              onClick={() => void aggiornaFonte(f).then((n) => avvisa(`${n} contenuti`), errore)}
            >
              Aggiorna
            </button>
            <button
              className="btn testo"
              onClick={() =>
                void db.fonti.delete(f.id).then(async () => {
                  await db.cache.where('fonte').equals(f.id).delete();
                  const c = catalogo.get();
                  catalogo.set({ ...c, mie: c.mie.filter((x) => x.fonteId !== f.id) });
                  avvisa('Fonte tolta', {
                    nome: 'Annulla',
                    fai: () => void db.fonti.put(f).then(() => aggiornaFonte(f)),
                  });
                }, errore)
              }
            >
              Togli
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
