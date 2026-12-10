# Ricerca YouTube (PARTE 12)

Codice: `supabase/functions/youtube` + `supabase/functions/_shared/youtube-core.js` (server), `src/youtube/` (app).

## Cosa fa

Nel Feed, «Cerca su YouTube»: testo + durata (brevi/medi/lunghi) → fino a 8 video **incorporabili**, in cinese
(`relevanceLanguage=zh`, `safeSearch=moderate`) con titolo, canale, data, durata (o «in diretta») ed estratto. Nessuna immagine di
terzi (niente richieste a server esterni dal solo elenco). Per ogni video:

- **Apri nel lettore** – lettore incorporato (API IFrame ufficiale, `youtube-nocookie`); se l'incorporamento fallisce compare «Apri sul sito originale».
- **Aggiungi al Feed** – elemento «Video» tra i link; i video YouTube nel Feed hanno sempre «Apri nel lettore».
- **Apri su YouTube** – nuova scheda.

## Sottotitoli

La sola chiave API **non** permette di scaricare i sottotitoli (servirebbe l'OAuth del proprietario del video) e l'app non
estrae nulla dalle piattaforme. Quindi: nel lettore, «Aggiungi sottotitoli (SRT o VTT)» → parole cliccabili, pinyin, dizionario,
salvataggio come per ogni contenuto. I sottotitoli restano sul dispositivo (`ih.yt`, ultimi 30 video, 500 000 caratteri ciascuno).
`#leggi/yt-<id>` riapre il video con titolo e sottotitoli; le parole salvate «Riapri nel contenuto» ripartono dal punto giusto.

## Sicurezza e costi

- La chiave Google è un segreto della funzione (`YOUTUBE_API_KEY`), mai nel frontend, nei file o nelle risposte.
- La funzione accetta richieste solo con `apikey` = `APP_PUBLIC_KEY` (filtro minimo, la chiave è pubblica), solo dalle origini di
  `ALLOWED_ORIGINS`, max 20 ricerche/10 minuti per indirizzo, query ≤ 100 caratteri, cache 10 minuti.
- Una ricerca costa ~101 unità di quota (search 100 + videos 1) su 10 000 al giorno. Quota esaurita → messaggio chiaro (429).
- Offline la ricerca lo dichiara senza provare la rete.

## Verifiche

`tests/youtube-core.test.js` (funzione con API simulata: durate, filtro non incorporabili, cache, errori, quota, chiave, limite, CORS),
`tests/youtube-client.test.js`, `tests/e2e/youtube.e2e.cjs` (ricerca, Feed, lettore, sottotitoli, quota, offline, axe).
**Non provato con l'API reale di YouTube né con un telefono.**
