// Guida consultabile, con ricerca, e fonti e licenze.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cambia } from '../dati/stato';
import { Freccia } from '../componenti/base';

const VOCI: [string, string, string[]][] = [
  [
    'Le due app',
    'Che differenza c’è con Hanzi Studio?',
    [
      'Hanzi Studio è il quaderno: lì studi e ripassi le parole. Interactive Hanzi è la casa del tè: qui guardi, ascolti e leggi cinese vero.',
      'Le due app hanno lo stesso account e si parlano: le parole che studi là si riconoscono qui, e quelle che incontri qui arrivano là.',
    ],
  ],
  [
    'Le due app',
    'Come mando una parola a Studio?',
    [
      'Tocca la parola in un testo o in un titolo e poi «Manda a Hanzi Studio».',
      'In Studio la trovi subito in Bozze, nella sezione «In arrivo da Interactive», con la frase, la fonte e il minuto. Decidi tu se accettarla, cambiarla o scartarla.',
      'Se la parola è già tra le tue schede, si aggiunge solo il nuovo contesto: nessun doppione.',
    ],
  ],
  [
    'Le due app',
    'Guardare un video cambia i miei ripassi?',
    [
      'No. Guardare e ascoltare non è un ripasso: i ripassi cambiano solo quando rispondi tu in Hanzi Studio.',
    ],
  ],
  [
    'Le due app',
    'Che cosa vogliono dire le sottolineature?',
    [
      'Linea continua: la studi in Studio. Tratteggiata: è in bozza. Puntinata: è nuova. Nessuna linea: è consolidata.',
      'Le spegni da Io, Lettura.',
    ],
  ],
  [
    'Guardare e ascoltare',
    'Come metto la trascrizione a un video di YouTube?',
    [
      'Apri il video su YouTube, tocca «…altro» sotto il titolo e poi «Mostra trascrizione». Copia tutto, compresi i tempi.',
      'Torna qui, tocca «Aggiungi il testo» e incolla. Ogni parola diventa toccabile e la riga segue il video.',
      'Se hai un file SRT, VTT o LRC puoi caricarlo dallo stesso punto.',
    ],
  ],
  [
    'Guardare e ascoltare',
    'E per le canzoni?',
    [
      'Tocca «Aggiungi il testo»: puoi cercarlo su LRCLIB, un archivio libero di testi con i tempi, oppure incollarlo.',
    ],
  ],
  [
    'Guardare e ascoltare',
    'Come ripeto un pezzetto?',
    [
      'Il pulsante A–B: il primo tocco segna l’inizio, il secondo la fine, il terzo toglie il ciclo.',
      'Il pulsante con la freccia e il numero 1 ripete la frase in corso. Quante volte lo scegli in Io, Ascolto.',
    ],
  ],
  [
    'Guardare e ascoltare',
    'Dettato e ripetizione a voce',
    [
      'Nel lettore tocca il manubrio. Nel dettato ascolti e scrivi, e vedi quali caratteri mancavano. Nella ripetizione senti la frase, la ripeti e ti riascolti: la registrazione resta solo sul dispositivo.',
    ],
  ],
  [
    'Guardare e ascoltare',
    'Perché alcuni video si aprono fuori?',
    [
      'Chi li pubblica non permette di guardarli in altre app. In quel caso trovi il pulsante per aprirli su YouTube.',
    ],
  ],
  [
    'Guardare e ascoltare',
    'La voce è vera?',
    [
      'Negli audio e nei video sì. Quella che legge le parole e le letture è una voce sintetica del tuo dispositivo, e l’app lo dice sempre.',
    ],
  ],
  [
    'Contenuti',
    'Da dove arrivano?',
    [
      'Da oltre duecento fonti pubbliche, controllate ogni poche ore: canali, podcast, giornali di orientamenti diversi, blog. L’editore è sempre indicato.',
      'Le letture graduate e i chengyu sono scritti per questa app con l’aiuto di un’AI, senza la rilettura di un madrelingua. Le poesie e i classici sono opere di pubblico dominio, con una traduzione di servizio.',
    ],
  ],
  [
    'Contenuti',
    'Come aggiungo qualcosa di mio?',
    [
      'Da Scopri tocca il più: puoi incollare un link, un testo o l’indirizzo RSS di una fonte.',
      'Su Android, con l’app installata, usa «Condividi» da YouTube o dal browser e scegli Interactive.',
    ],
  ],
  [
    'Contenuti',
    'Come ottengo la traduzione italiana?',
    [
      'Nel lettore apri i tre puntini e «Traduzione italiana con un’AI». Copi il messaggio, lo incolli nell’AI che usi e riporti qui la risposta. L’app controlla che le righe tornino.',
    ],
  ],
  [
    'Contenuti',
    'Che cosa funziona senza rete?',
    [
      'Le letture, i testi che hai salvato, il dizionario e le raccolte. Tocca una volta «Prepara per l’uso senza rete» in Io, Dati. I video e i podcast hanno bisogno della rete.',
    ],
  ],
  [
    'I tuoi dati',
    'Dove sono?',
    [
      'Sul tuo dispositivo e, se entri con l’account, nel tuo spazio personale per ritrovarli sugli altri dispositivi. Puoi scaricarne una copia quando vuoi.',
    ],
  ],
];
export function Guida() {
  const [q, setQ] = useState('');
  const vai = useNavigate();
  const v = VOCI.filter(([g, t, r]) =>
    `${g} ${t} ${r.join(' ')}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div className="pagina" style={{ maxWidth: '44rem' }}>
      <header className="testata">
        <h1>Guida</h1>
      </header>
      <div className="blocco pila">
        <input
          type="search"
          aria-label="Cerca nella guida"
          placeholder="Cerca nella guida"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="riga avvolgi">
          <button
            className="btn giada"
            onClick={() => (cambia({ tutorial: 'percorso', visti: [] }), vai('/'))}
          >
            Rifai il percorso guidato
          </button>
          <button className="btn vuoto" onClick={() => cambia({ tutorial: 'da-fare' })}>
            Rifai la preparazione iniziale
          </button>
        </div>
        {[...new Set(v.map((x) => x[0]))].map((g) => (
          <section key={g}>
            <h2>{g}</h2>
            {v
              .filter((x) => x[0] === g)
              .map(([, t, r]) => (
                <details key={t} className="gruppo">
                  <summary style={{ fontSize: '1.05rem' }}>
                    <span>{t}</span>
                    <Freccia />
                  </summary>
                  <div style={{ gap: '0.6rem' }}>
                    {r.map((p, k) => (
                      <p key={k}>{p}</p>
                    ))}
                  </div>
                </details>
              ))}
          </section>
        ))}
        {!v.length && <p>Nessuna voce con queste parole.</p>}
        <section id="licenze" className="pila">
          <h2>Fonti e licenze</h2>
          <p>
            Dizionario:{' '}
            <a href="https://cc-cedict.org/" target="_blank" rel="noreferrer">
              CC-CEDICT
            </a>
            , CC BY-SA 4.0. Liste HSK 3.0: complete-hsk-vocabulary, MIT. Divisione in parole: jieba,
            MIT. Pinyin: pinyin-pro, MIT. Conversione dei caratteri: OpenCC, Apache 2.0.
          </p>
          <p>
            Caratteri: Noto Serif SC, LXGW WenKai, Newsreader, Figtree e Inter, SIL Open Font
            License. Libreria di collegamenti: chinese-immersion-library, CC0. Testi delle canzoni
            su richiesta: LRCLIB.
          </p>
          <p>
            Video, audio, foto e articoli appartengono ai rispettivi editori e si vedono con i
            lettori ufficiali o attraverso i loro feed pubblici.
          </p>
        </section>
      </div>
    </div>
  );
}
