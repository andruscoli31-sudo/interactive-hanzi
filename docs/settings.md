# Impostazioni (PARTE 8)

Vista `#impostazioni` (icona in alto a destra). Salvate nel dispositivo (`ih.settings`) e, con un account collegato,
nella tabella `user_settings`.

| Sezione   | Impostazione                    | Effetto reale                                                                                                  |
| --------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Aspetto   | Tema (scuro/chiaro/dispositivo) | `data-theme` sull'elemento radice; applicato prima del disegno (nessun lampo)                                  |
|           | Colore d'accento                | `data-accent`: lime, ciano, viola, rosa; contrasti AA verificati in `tests/settings.test.js`                   |
|           | Dimensione del testo            | `data-text-size`: scala `rem` di tutta l'interfaccia (87,5–125 %)                                              |
|           | Animazioni                      | `data-motion="off"`: durate azzerate                                                                           |
| Lettura   | Pinyin                          | stato iniziale del pulsante Pinyin (che resta usabile in ogni momento)                                         |
|           | Dimensione della trascrizione   | preferenza del lettore (`ih.reader`)                                                                           |
|           | Velocità di riproduzione        | velocità iniziale all'apertura di un contenuto                                                                 |
| Contenuti | Tipologie                       | le tipologie disattivate spariscono dal feed (almeno una resta attiva)                                         |
|           | Raffreddamento                  | giorni (3–90, predefinito 14) in cui un contenuto aperto non ricompare nel Feed (`docs/feeds.md`, «Rotazione») |
|           | Interessi                       | salvati; li userà la PARTE 9 (consigli): oggi non cambiano il feed                                             |
| Fonti     | Gestione                        | attiva/disattiva e rimuovi le fonti; l'aggiunta resta nel Feed                                                 |
| Dati      | Backup JSON, importazione       | vedi sotto                                                                                                     |

## Backup

`createBackup` raccoglie libreria (salvati, bozze, cartelle), fonti ed elementi del feed (solo titolo, link, estratto),
impostazioni, preferenze del lettore e del pinyin. Nessuna chiave o password. L'importazione valida il file
(app, formato, struttura) prima di toccare i dati; modalità **sostituisci** (ripristino) o **unisci** (per id, vince la
modifica più recente, idempotente). Dopo l'importazione la pagina si ricarica. Sull'app Android il file si consegna
con il pannello di condivisione (`src/platform.js`).

## Database

`src/settings/remote.js` legge/scrive la riga `user_settings` dell'utente (RLS) con la chiave anon + il token della sessione.
Conflitti: vince l'ultima modifica. **Senza sessione resta tutto sul dispositivo e l'interfaccia lo dice**: l'accesso
all'account non è ancora nell'app (non previsto nelle parti 0–8), quindi la copia nel database è pronta e testata con
`fetch` simulato ma non ancora attiva. `src/config.js` ha il nuovo campo `supabaseUrl`.

## Dettagli da affinare

Sezione separata in fondo a Impostazioni (`src/settings/todos.js`, voci iniziali in `src/settings/todo-seeds.js`): attività a carico dell'utente, **solo sul
dispositivo** (`ih.todos`, come `config-store.js`; non nel database condiviso, non si sincronizzano con Hanzi, non nel backup). Ogni voce: titolo, data di
creazione (giorno/mese/anno), «Dettagli» che apre/chiude i passi in ordine (comandi in un blocco con «Copia comando») e un cestino che elimina la voce dopo conferma
(«Sì, è completata: elimina»). Ordine: dalla più recente; nessun contatore né notifica. Le voci iniziali si aggiungono una sola volta (una voce eliminata non ricompare).
Test: `tests/todos.test.js`, e2e `npm run e2e:todos` (390×844).
