# Salvataggio, contenitori e bozze (PARTE 7)

Tutto vive nel dispositivo (`ih.library`, stesse entità e nomi di colonna dello schema condiviso, `docs/schema.md`);
**nessuna sincronizzazione con Hanzi SRS** (PARTE 10).

## Moduli

| File                         | Compito                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `src/library/repo.js`        | archivio; `saveWord`, `saveSentence` (idempotenti), `ensureContent/Word/Occurrence`     |
| `src/library/query.js`       | ricerca e filtri (testo, data, fonte, tipologia, genere), riapertura del contenuto      |
| `src/library/drafts.js`      | bozze: aggiungi, modifica, riordina, elimina                                            |
| `src/library/collections.js` | cartelle annidabili: crea, rinomina, sposta (niente cicli), elimina; contenuti e parole |
| `src/library/ui.js`          | pannello Raccolte: schede Salvati · Bozze · Cartelle                                    |

## Comportamento

- **Parola con contesto**: dal pannello lessicale, «Aggiungi a Hanzi» salva parola + frase + traduzione + fonte + momento + data.
  Una parola già salvata in un altro contesto aggiunge il contesto, senza duplicare.
- **Frase intera**: «Salva la frase» (idempotente per fonte + segmento + istante + testo).
- **Ritrovare il contesto**: in Salvati, «Riapri nel contenuto» porta a `#leggi/<id>@<ms>` e il lettore parte da quel punto
  (solo per contenuti che si possono riaprire: quelli di prova; i file locali non sopravvivono al ricaricamento).
- **Ricerca e filtri**: testo (caratteri, pinyin anche senza toni, significato, frase, traduzione, titolo), genere, fonte,
  tipologia, intervallo di date (giorno finale incluso). Le opzioni di fonte e tipologia vengono dai dati.
- **Bozze**: note, frasi e parole; modifica, Su/Giù (tastiera e lettori di schermo; nessun trascinamento obbligatorio),
  eliminazione in due passaggi. Si aggiungono da qualsiasi punto con l'evento `ih:add-draft` (oggi: pannello lessicale, schede
  del Feed, modulo note). Una bozza non è un salvataggio.
- **Cartelle**: nomi unici per livello (senza distinguere maiuscole), annidamento, sposta/rinomina, elementi spostabili tra
  cartelle. Eliminare una cartella manda le sottocartelle al livello principale e lascia salvati contenuti e parole.

## Limiti

- Dati solo locali finché non c'è la sincronizzazione; il browser può cancellarli se si svuota la memoria del sito
  (usa il backup in Impostazioni › Dati).
- Il riordino è con pulsanti Su/Giù, non per trascinamento.
- Una frase non entra direttamente in una cartella: si aggiunge il suo contenuto.

## Bozze verso Hanzi (FASE 5)

Le parole salvate come bozze restano in Raccolte › Bozze con la **data e ora di creazione sempre visibili**. «Invia a Hanzi» (su una bozza o su una
selezione; senza selezione, su tutte le parole) usa lo schema condiviso, senza entità nuove (`src/library/send.js`):

- **Riconoscimento automatico**: carattere e pinyin con toni dalla parola salvata; traduzione di riserva in **inglese da CC-CEDICT, marcata «provvisoria»**
  (`enProv`); frase d'esempio dal contesto salvato (vuota se manca).
- **Dove finiscono i dati**: i campi in preparazione stanno in `drafts.extra.fields` (it, ex, tags, cat, enProv); all'invio passano in
  `lexical_items.extra.hanzi` (campi senza colonna, `docs/schema.md` §5) **riempiendo solo i vuoti**: ciò che è già compilato in Hanzi non si sovrascrive.
  `drafts.extra.sent_at` ricorda l'invio; `created_at` non cambia mai. L'invio è idempotente (nessun doppione). La sincronizzazione è quella esistente (`docs/sync.md`).
- **Italiano da un'IA esterna**: «Copia per IA» genera il testo (parole + formato fisso `### carattere / pinyin / italiano / esempio / tag / categoria`);
  «Incolla risposta» abbina ogni voce alla parola con lo stesso carattere (se ci sono omografi serve la riga `pinyin:`) e compila i campi.
  Errore chiaro e **nessun salvataggio parziale** se una voce non è riconosciuta, se una parola manca, se manca l'italiano o se una voce è doppia.
  Se la bozza era già stata inviata, i campi nuovi raggiungono la parola (solo dove vuoti). L'app non manda nulla a servizi esterni; tag e categoria li compila l'utente (anche a mano con «Campi») o l'IA.
- Test: `tests/send-hanzi.test.js`, e2e `npm run e2e:send` (390×844 e 1180×820).

## Pin nelle cartelle (2026-12-12)

Un **pin** è un collegamento tra un contenuto e una cartella: una riga di `collection_contents` (`collection_id`, `content_id`, `position`, `added_at`).
Nessuna entità nuova, nessuna migrazione, nessuna copia: se il contenuto non è ancora nell'archivio si crea una riga `contents` minima
(chiave `yt-<id>`, la chiave del salvato o `web:<url>`; tipo, titolo, URL) e le si collega. Un contenuto può stare in più cartelle.

- Logica pura in `src/library/pins.js` (`pinToFolder`, `createFolderWithPin`, `unpin`, `movePin`, `moveFolder`, `foldersForSheet`, `coverOf`).
- **Dedup**: lo stesso contenuto nella stessa cartella non si aggiunge due volte (anche se arriva con chiave diversa ma stesso indirizzo): esito `duplicate`, nessuna modifica.
- «Crea cartella» dal foglio salva cartella e pin in un solo passo; nome vuoto o già usato → errore e nessun dato toccato.
- Nessun limite al numero di cartelle (scelta di Andrea).
- **Raccolte › Cartelle**: griglia delle cartelle di primo livello con copertina e conteggio dei pin diretti. Copertina = prima immagine tra i pin;
  se nessun pin ha un'immagine, la tinta della tipologia del primo pin; cartella vuota: riquadro neutro con icona cartella.
  Le sottocartelle si aprono dentro la cartella (griglia «Sottocartelle»). Il foglio del feed mostra invece l'elenco piatto con il percorso.
- Riordino con pulsanti (Riordina › Prima/Dopo per le cartelle, Su/Giù per i pin), non per trascinamento. Rinomina; elimina una cartella senza toccare i contenuti.
- Ogni operazione su cartelle e pin emette `ih:library-changed` (Feed, Ricerca e sincronizzazione si aggiornano).
