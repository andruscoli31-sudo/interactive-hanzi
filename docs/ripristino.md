# Tornare alla versione di prima

Le versioni precedenti sono salvate su GitHub in due branch che non si modificano più.

| App                               | Branch                                              | Ultimo commit |
| --------------------------------- | --------------------------------------------------- | ------------- |
| Interactive Hanzi, prima versione | `archivio/interactive-v1` in `interactive-hanzi`    | `4939cc8`     |
| Hanzi Studio, prima del ponte     | `archivio/studio-prima-del-ponte` in `hanzi-studio` | `3080ad6`     |

## Rimettere online la prima versione

1. Apri il repository su GitHub, scheda **Actions**.
2. A sinistra scegli **Pubblica** (in Studio il nome è quello del suo workflow di pubblicazione).
3. A destra **Run workflow**, poi nel menu **Use workflow from** scegli il branch di archivio e conferma.
4. Se GitHub risponde che il branch non può pubblicare: **Settings**, **Environments**, **github-pages**, **Deployment branches and tags**, aggiungi il nome del branch di archivio, poi ripeti il punto 3.

In Interactive, prima di farlo, disattiva la pubblicazione automatica (**Actions**, **Pubblica**, menu con i tre puntini, **Disable workflow**), altrimenti entro 4 ore torna la versione nuova. Per tornare alla versione nuova riattivala e avviala da `main`.

## E i dati?

- Interactive 2 legge i dati della prima versione (chiavi `ih.*` del browser) e non li cancella: la prima versione li ritrova come li aveva lasciati. Ciò che hai aggiunto nella seconda versione resta nella seconda (IndexedDB `interactive-hanzi`).
- Hanzi Studio cambia versione dell'archivio solo in avanti. Prima di tornare indietro scarica una copia da Impostazioni, Backup.
