# Il ponte tra Hanzi Studio e Interactive Hanzi

Versione del contratto: 1. Il codice è in `src/ponte/`, con gli stessi file nei due repository. L'esempio `src/ponte/contratto.prova.json` è letto dai test di entrambi: se una delle due app cambia il contratto da sola, i suoi test falliscono.

## La regola

Interactive non modifica mai lemmi o stati di ripasso di Studio. Scrive in una casella di arrivo in sola aggiunta. Studio la legge, chiede all'utente, e trasforma la risposta nei propri eventi. Guardare e ascoltare non è un ripasso.

| Tabella    | Chi scrive  | Che cosa contiene                                                 | Cambia dopo la scrittura |
| ---------- | ----------- | ----------------------------------------------------------------- | ------------------------ |
| `arrivi`   | Interactive | parola o frase, pinyin, frase, fonte, minuto, riga, data          | mai                      |
| `ricevute` | Studio      | accettato, contesto aggiunto, scartato, ripristinato              | mai, vale l'ultima       |
| `stati`    | Studio      | fotografia dei lemmi: consolidata, in studio, in bozza, difficile | si riscrive              |
| `giornate` | entrambe    | minuti e attività del giorno, una riga per app e dispositivo      | si aggiorna              |
| `vetrina`  | Interactive | il contenuto consigliato di oggi                                  | si riscrive              |

## Dove stanno i dati

Sullo stesso dispositivo le due app hanno la stessa origine, sia su GitHub Pages sia nell'APK: condividono il database IndexedDB `hanzi-ponte` e si avvisano con un `BroadcastChannel`. Per questo il ponte è immediato e funziona senza rete.

Tra dispositivi diversi passano da Supabase `arrivi`, `ricevute` e `giornate` (`stati` e `vetrina` ogni dispositivo li ricalcola). Le tabelle sono in `supabase/hanzi-comune.sql`: ogni utente legge solo le proprie righe, si scrive solo con la funzione `hanzi_invia`, che non cambia mai un arrivo o una ricevuta già scritti e tiene la versione precedente delle altre righe in `hanzi_storia`.

Le preferenze comuni (tema, pinyin, dimensione del testo, minuti al giorno) sono in `localStorage`, chiave `hanzi.comuni`, e si possono separare.

## Indirizzi

| Da          | A                               | Indirizzo                                                            |
| ----------- | ------------------------------- | -------------------------------------------------------------------- |
| Studio      | una parola nel mondo reale      | `/interactive-hanzi/parola/<parola>?da=<ritorno>`                    |
| Studio      | il punto esatto di un contenuto | `/interactive-hanzi/leggi/<contenuto>?ms=<ms>&riga=<n>&da=<ritorno>` |
| Interactive | la scheda del lemma             | `/hanzi-studio/archivio/lemma/<id>?da=<ritorno>`                     |
| Interactive | le parole da rivedere           | `/hanzi-studio/bozze?vista=arrivi&da=<ritorno>`                      |
| Interactive | una scheda di grammatica        | `/hanzi-studio/archivio/grammatica/<id>?da=<ritorno>`                |

`da` è il punto a cui tornare. Si accettano solo percorsi interni delle due app (`ritornoValido`).

## Cambiare il contratto

Modificare i file in un repository, copiarli nell'altro, aggiornare l'esempio, far passare i test in entrambi. Un campo nuovo facoltativo resta versione 1; un cambiamento che le app vecchie non capiscono richiede la versione 2 e il supporto della 1.
