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
