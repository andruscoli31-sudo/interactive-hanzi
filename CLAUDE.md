# Interactive Hanzi

## Cos'è

App companion di Hanzi SRS (app flashcard FSRS per vocabolario cinese). Interactive Hanzi
fa vivere il cinese autentico (video, canzoni, notizie, blog) e trasforma ciò che lo studente
incontra in vocabolario salvato. Il ripasso resta in Hanzi SRS: qui non si duplica.

## Utente e uso

- Uso personale, studente italiano di livello A1–A2 in mandarino.
- Priorità: smartphone e tablet. Desktop secondario.
- Lingua dell'interfaccia: italiano. Il contenuto cinese resta in cinese.
- Tutti i testi cinesi sono accompagnati da pinyin con toni, con pulsante di visibilità.

## Regole di progetto

- Frontend: PWA statica su GitHub Pages. Nessun segreto nel frontend.
- Backend: Supabase (piano gratuito) per dati e autenticazione. Funzioni serverless per
  chiamate che richiedono chiavi API (RSS, YouTube).
- Database condiviso con Hanzi SRS. Lo schema comune va rispettato: nessuna entità
  duplicata con nomi diversi.
- Segmentazione cinese con jieba (o equivalente). Dizionario CC-CEDICT. Licenza CC BY-SA:
  citare la fonte nell'interfaccia.
- Test: ogni parte deve includere test automatici per la logica (segmentazione, pinyin,
  salvataggio, sync). Nessuna parte si chiude con test rossi.
- Commit piccoli, uno per attività, messaggi in italiano.
- Una parte alla volta. A fine parte: aggiornare "Stato di avanzamento", proporre il commit,
  fermarsi. Se una scelta non è coperta dal brief, fermarsi e chiedere.

## Design (fonte di verità: docs/design-system.md, derivato dal Design System 1.0)

### Principi

- Editorialità: gerarchia tipografica netta, composizione sobria.
- Centralità del contenuto: video, testi, musica e fonti prevalgono sull'interfaccia.
- Supporto contestuale: il lessico si approfondisce senza interrompere la fruizione.
- Continuità: ogni parola collegata alla sua occorrenza e al sistema Hanzi SRS.

### Palette (tema scuro di default)

- Void Black #09090B (background), Surface Dark #111114 (pannelli), Elevated #19191E (card)
- Acid Lime #C6FF00: unico accento dominante (brand, selezioni, azioni primarie)
- Testo: primario #F4F4F5, secondario #A1A1AA, muted #71717A
- Bordo #29292F
- Funzioni semantiche circoscritte: Audio/sincronizzazione #00D9FF, Musica #FF3DAB,
  Approfondimento #A78BFA, Avvisi #FF9F43
- Vietati: gradienti estesi, glow persistenti, superfici cromaticamente competitive.

### Tipografia

- Geist: navigazione, titoli, interfaccia
- Noto Sans SC: cinese semplificato (21–25 px nel lettore)
- Inter: pinyin (15–17 px), traduzioni e definizioni (15–17 px)
- IBM Plex Mono: timestamp e metadati tecnici

### Forme e ritmo

- Raggi: 5, 9, 13, 18 px
- Spaziatura su multipli di 4 px: 4, 8, 12, 16, 24, 32, 48
- Icone lineari, 18–20 px

### Movimento

- Hover e pulsanti 120–160 ms; piccoli pannelli 180–240 ms; cambio vista 250–350 ms;
  pannelli laterali 350–450 ms.
- Skeleton scuri durante il caricamento. Rispettare sempre prefers-reduced-motion.

### Accessibilità

- WCAG 2.2 AA. Focus visibile, navigazione da tastiera, etichette chiare.
- Dimensioni del testo regolabili.
- Lo stato non dipende solo dal colore (es. frase attiva: anche bordo o icona).

### Token CSS

Usare esattamente i token di docs/design-system.md, con variabili `--color-*`, `--bg-*`,
`--text-*`, `--border-*`, `--font-*`, `--radius-*`, `--space-*`. Nessun valore hard-coded fuori dai token.

## Ordine delle parti

0 Setup · 1 Schema e backend · 2 Design system · 3 Navigazione (tre pannelli) ·
4 Lettore multimediale · 5 Segmentazione e dizionario · 6 Fonti e feed ·
7 Salvataggio, contenitori e bozze · 8 Impostazioni · 9 Consigli ·
10 Sincronizzazione con Hanzi SRS · 11 Offline · 12 Ricerca YouTube ·
13 Rifinitura, accessibilità e test su dispositivi

## Modello dati (da rispettare nella PARTE 1)

Tre entità separate: **Content** (fonte, tipo, titolo, URL, metadati, media),
**Lexical item** (caratteri, pinyin, significato, note), **Occurrence** (frase, timestamp,
segmento, contesto). Raccolte = entità autonome, relazione molti-a-molti con i contenuti;
parole↔contenuti molti-a-molti. Ogni entità: ID persistente + strategia esplicita per
conflitti, aggiornamenti e deduplicazione.

## Stato di avanzamento

- PARTE 0 – Setup: completata 2026-12-09. Aperto: attivare GitHub Pages
  (Settings → Pages → Source: GitHub Actions) quando il repository sarà su GitHub.
- PARTE 1 – Schema e backend: completata lato codice 2026-12-09 (migrazioni SQL, RLS,
  `docs/schema.md`, 19 test su Postgres in memoria). Aperto: creare il progetto Supabase
  (piano gratuito) e applicarvi le migrazioni con `supabase db push`; condividere
  `docs/schema.md` con Hanzi SRS e allineare le tabelle già esistenti là.
- PARTE 2 – Design system: completata 2026-12-09 (token, 7 componenti con stati, pagina di prova
  `design/index.html` in tema scuro e chiaro, font locali, 110 test su contrasti e igiene dei token).
  Decisioni approvate: tema chiaro con oliva #4A6000 per testi/bordi; `--text-muted` #71717A solo su
  elementi disabilitati/decorativi; pagina di prova pubblicata in `/styleguide` con noindex.
  Aperto: test visivi automatici a 390/834 px con Playwright nella PARTE 13.
- Integrazione con Hanzi SRS (2026-12-09): mapping `D.dict`+`D.cards` → `lexical_items` (chiave zh+py,
  `legacy_dict_id`/`legacy_card_id`, `extra`), Bozze → `drafts`; `D.srs` resta in Hanzi. Migrazione in
  3 tappe con backup, branch dedicato e PR (`docs/schema.md` §5). Migrazione SQL 4 aggiunta.
  Il repository `hanzi` si modifica solo con accesso push e ok esplicito di Andrea (dato per il ponte, 2026-12-10).
  Aperto: applicare le migrazioni (guida in `docs/supabase-setup.md`) e verificare RLS di `user_data`.
- PARTE 3 – Navigazione e struttura: completata 2026-12-09 (tre aree, barra in basso su telefono/tablet,
  pannelli laterali su tablet, tre colonne da 1100 px, pulsante pinyin persistente, schermate vuote;
  `docs/navigation.md`; 18 test unitari nuovi + 22 verifiche end-to-end con `npm run e2e`).
  Da confermare: su tablet in verticale (640–1099 px) Raccolte e Approfondimento sono pannelli laterali,
  non colonne. Aperto: il pinyin si salva solo sul dispositivo (database nella PARTE 8); e2e fuori dalla CI;
  scorrimento per area non ancora preservato (nessun contenuto).
- PARTE 4 – Lettore multimediale: completata 2026-12-09 (`docs/reader.md`). SRT/VTT sincronizzato con audio di prova,
  quattro modalità, pinyin sopra o al tocco, ripetizione frase/segmento, velocità, parole cliccabili, pannello lessicale
  senza interrompere la riproduzione, «Aggiungi a Hanzi» con controllo duplicati (salvataggio locale), collegamento esterno
  se l'incorporamento non è consentito. 240 test unitari, 22 + 47 verifiche e2e (`npm run e2e`) incl. axe-core WCAG 2.2 AA.
  Corretto anche un difetto della PARTE 3: la barra in basso era alta 83 px invece di 64 (`box-sizing`).
  Provvisori: segmentazione/pinyin/glossario (PARTE 5), salvataggio locale (PARTE 7/10). Aperto: YouTube verificato solo
  con simulazioni; prove con lettori di schermo e dispositivi reali (PARTE 13).
- PARTE 5 – Segmentazione e dizionario: completata 2026-12-09 (`docs/lexicon.md`). jieba (WebAssembly) per le parole,
  CC-CEDICT locale (121 824 voci, indici per parola/carattere e per pinyin con e senza toni), polifonia con voto delle parole
  del dizionario (test su 行, 长, 还), pannello con tutte le letture, significato, frase ed esempi, attribuzione CC BY-SA 4.0
  sempre visibile. Sostituiti segmentazione, pinyin e glossario provvisori della PARTE 4. Nessun salvataggio nuovo oltre a quello
  locale già presente. Da sapere: i significati sono in inglese (CC-CEDICT); prima apertura ~7 MB (cache offline nella PARTE 11);
  «还钱» resta letto *hái* (assente da CC-CEDICT, *huán* è selezionabile nel pannello).
- PARTE 6 – Fonti e feed: completata 2026-12-09 (`docs/feeds.md`). Funzione Edge `feed` (RSS 2.0/RDF/Atom, pagine per link manuali,
  protezione SSRF, cache 5 min) + vista Feed (fonti con anteprima, link manuale, categorie, filtri per tipologia e fonte, cache 15 min).
  Verificati con feed reali BBC 中文 e DW 中文; 341 test unitari, 28 verifiche e2e. Aperto: la funzione va distribuita dall'utente
  (`supabase functions deploy feed`, `ALLOWED_ORIGINS`, `src/config.js` con la sola chiave anon, vedi `docs/supabase-setup.md` §7);
  dati feed solo locali; gli estratti non sono ancora leggibili con parole selezionabili; fonti zh-Hant segnalate.
- PARTE 7 – Salvataggio, contenitori e bozze: completata 2026-12-09 (`docs/library.md`, migrazione SQL 5). Parola con contesto
  (frase, traduzione, fonte, momento, data) e frase intera, idempotenti; Raccolte con tre schede: Salvati (ricerca e filtri per
  testo, genere, fonte, tipologia, date; «Riapri nel contenuto» riparte dal punto salvato), Bozze (note/frasi/parole, modifica,
  Su/Giù, aggiunta da lettore e feed), Cartelle (annidate, sposta/rinomina/elimina). Nessuna sincronizzazione con Hanzi SRS.
  Dati locali (backup in Impostazioni › Dati). Riordino con pulsanti, non per trascinamento.
- PARTE 8 – Impostazioni: completata 2026-12-09 (`docs/settings.md`). Aspetto (tema, 4 accenti, testo, animazioni), Lettura
  (pinyin, trascrizione, velocità), Contenuti (tipologie nel feed, interessi), Fonti, Dati (backup/importazione JSON sostituisci
  o unisci). Ogni valore ha un effetto verificato, tranne gli interessi (li usa la PARTE 9). Copia nel database (`user_settings`)
  pronta e testata con fetch simulato, ma inattiva: manca l'accesso all'account. 391 test unitari + 22/57/28/30/27 e2e.
- APK Android (richiesto a fine PARTE 8, 2026-12-09, `docs/android.md`): Capacitor 7 impacchetta la stessa app web; APK di debug
  (firmato con chiave di debug, installabile) con `npm run apk` → `dist-apk/interactive-hanzi-debug.apk`; flusso CI manuale
  `.github/workflows/apk.yml`. Non provato su un telefono reale (nessun emulatore qui). ATTENZIONE: nel commit `67e237d` era finita
  una chiave `sb_secret_…` in `src/config.js`: è stata tolta dal file ma resta nella cronologia di git → va ruotata subito su
  Supabase; nel frontend va solo la chiave pubblica (anon/publishable).
- PARTE 9 – Consigli: completata 2026-12-10 (`docs/recommend.md`). «Per te» nel Feed: punteggio = somma di parole studiate (+3),
  interessi (+4), tipologie scelte (+2), siti già salvati (+2/+3); ogni consiglio mostra i motivi con i punti e il riquadro
  spiega la formula. Nessun machine learning, tutto sul dispositivo. Limiti: parole chiave fisse, corrispondenza per sottostringa.
- PARTE 10 – Sincronizzazione con Hanzi SRS: completata lato codice 2026-12-10 (`docs/sync.md`). Accesso email+password (Supabase Auth,
  solo chiave pubblica), motore di sincronizzazione (scarico → fusione per id o chiave naturale con rimappatura → invio, conflitti
  «vince l'ultima modifica», eliminazioni logiche), «Importa da Hanzi SRS» (Tappa 1, sola lettura), scheda parola `#parola/<id>` con
  tutti i contesti, impostazioni sincronizzate dopo l'accesso. Motore provato su Postgres vero (RLS, indici unici). Aperto: provarlo
  sul progetto reale (chiave pubblica in `src/config.js`, migrazioni 1–5 applicate); Hanzi SRS deve fare la Tappa 2 (leggere
  `lexical_items`) perché una parola salvata qui compaia lì: il repository `hanzi` è in sola lettura. Feed non sincronizzato.
- Correzione «siti non visualizzati» (2026-12-10): causa = chiave pubblica vuota in `src/config.js` → la funzione `feed` rifiutava le richieste.
  Ora la chiave pubblica (anon/publishable; le chiavi secret/service_role sono rifiutate) si inserisce in Impostazioni › Account e
  sincronizzazione (resta sul dispositivo, `src/config-store.js`), il Feed spiega cosa manca e propone fonti suggerite (BBC 中文, DW 中文).
- PARTE 11 – Offline: completata 2026-12-10 (`docs/offline.md`). Service worker con precache versionata (`npm run precache`, generato al deploy),
  dizionario/librerie/caratteri salvati su richiesta o con «Prepara per l'uso offline», aggiornamento solo su consenso, altri siti mai
  intercettati, etichetta «Offline», sync che riparte al ritorno della rete. Provato con un vero service worker (e2e): app, lettore e
  dizionario senza rete. Non provato su iOS/telefoni reali.
- PARTE 12 – Ricerca YouTube: completata lato codice 2026-12-10 (`docs/youtube.md`). Funzione Edge `youtube` (YouTube Data API v3, chiave solo come segreto del
  server, cache 10 min, limite per indirizzo, solo video incorporabili) + «Cerca su YouTube» nel Feed (titolo, canale, data, durata), «Apri nel lettore»,
  «Aggiungi al Feed», sottotitoli SRT/VTT portati dall'utente e ricordati sul dispositivo (YouTube non li dà con la sola chiave). Provato con la funzione
  simulata (unit + e2e), NON con l'API reale. Aperto: creare la chiave Google, `supabase functions deploy youtube` (vedi `docs/supabase-setup.md` §8).
- Ponte da Hanzi SRS (2026-12-10, Fase 3 di Hanzi SRS, ok di Andrea): «Approfondisci» in Hanzi apre `?q=<parola>` e scrive
  `hanzi-bridge` {v:1, focus, ts}; qui `src/bridge.js` mette la parola in primo piano in Ricerca (dopo l'aggiornamento di design; pinyin e significati
  CC-CEDICT), toglie la chiave e `?q=`. Solo la parola passa tra le app. 8 test unitari, 7 verifiche e2e (`npm run e2e:bridge`).
  Aperto: prova su telefono reale; nell'app Android la chiave non è condivisa (vale solo `?q=`).
- Correzione «non riesco ad aggiungere fonti RSS» (2026-12-11): la funzione `feed` era pubblicata con la verifica JWT del gateway,
  che rifiuta le chiavi `sb_publishable_…` (non JWT) con 401 senza CORS → l'app vedeva «Non riesco a raggiungere il servizio dei feed».
  Ora `supabase/config.toml` ha `verify_jwt = false` per `feed` e `youtube`, la funzione controlla da sé `APP_PUBLIC_KEY`, le origini
  GitHub Pages e Android (`https://localhost`) sono sempre ammesse, l'app manda `Bearer` solo con chiavi JWT e distingue
  funzione non pubblicata (404), chiave rifiutata e offline. Aperto: ripubblicare `supabase functions deploy feed` (e `youtube`).
- Aggiornamento di design FASE 1 + FASE 2 (2026-12-11, commit pubblicati su main). FASE 1: navigazione a quattro voci (Feed, Raccolte,
  Ricerca, Impostazioni): barra in basso su telefono e tablet verticale, rail a sinistra da 1100 px; Approfondimento non è più un'area ma
  un pannello che compare toccando una parola; trascrizione sotto il player sotto i 1100 px, a destra da 1100; area sicura (`--safe-top/bottom`)
  senza controlli sotto la Dynamic Island; Ricerca con schede «YouTube» e «Salvati» (stato chiaro se YouTube non è configurato). Sostituisce la
  navigazione «tre pannelli» della PARTE 3 (`docs/navigation.md` riscritto). FASE 2: Feed come bacheca a card (`docs/feeds.md`): 2/2/3 colonne,
  miniature con segnaposto per tipologia, pinyin dei titoli, filtri per tipologia/fonte/«Solo salvati», scorrimento a pagine, dettaglio nell'app
  con ritorno alla stessa posizione, caso non incorporabile. Palette dei segnaposto PROVVISORIA (decisione finale con il mockup). Verificati: unit,
  lint, prettier ed e2e (nav, reader, feed, board, library, settings, sync, offline, youtube). Da confermare: «Feed» nella barra, se già nel Feed,
  torna all'elenco; da un'altra vista riporta al lettore se aperto.
- Rettifica FASE 2: testo selezionabile degli articoli (2026-12-11, `docs/feeds.md`). Il tap su una card apre il dettaglio nell'app; per articoli, blog e link
  manuali il dettaglio mostra il testo cinese letto dalla pagina (nuova modalità `mode=article` della funzione `feed`, ok di Andrea; paragrafi di `<article>`,
  massimo 8000 caratteri, niente testo se il sito vieta archivio/anteprime con `robots`), con parole toccabili, pinyin secondo il pulsante, pannello della
  parola del lettore (foglio dal basso su telefono/tablet verticale, colonna a destra da 1100 px), «Aggiungi alle bozze» con frase e fonte, selezione di una
  frase → «Invia alle bozze» + toast. Ripiego: estratto interattivo + messaggio + «Apri sul sito» (+ «Riprova» per gli errori). Cache locale 24 h (`ih.articles`),
  nessuna modifica allo schema. Ponte da Hanzi SRS: la scheda della parola ora compare in Ricerca. Aperto: ripubblicare `supabase functions deploy feed`; non provato
  su pagine reali della BBC 中文 (host non raggiungibile dalla sandbox). Test: 583+ unitari, e2e `npm run e2e:article` (19) e tutte le altre suite verdi.
- Rettifica FASI 1–2: miniature delle card (2026-12-11, `docs/feeds.md`). Ogni card ha un'immagine: video YouTube → copertina pubblica dall'ID (`i.ytimg.com`, nessuna chiave);
  RSS → immagine del feed (`media:thumbnail`/`media:content`/enclosure/primo `<img>`); altrimenti, solo per le card visibili e a gruppi di 3, `mode=page` della funzione `feed`
  (og:image/twitter:image, poi prima immagine significativa del corpo); se manca, segnaposto per tipologia, mai errori. Immagini caricate dal sito d'origine (mai scaricate),
  scelta fatta dalla funzione `feed`, cache locale `ih.thumbs` (7 giorni; 1 giorno se assente). Nessuna modifica allo schema. Aperto: ripubblicare `supabase functions deploy feed`.
  Test: 600 unitari, `npm run e2e:thumbs` (13) e suite feed/board/article/library/settings verdi.
- Rettifica FASI 3 + 4 (2026-12-11, `docs/reader.md`, `docs/feeds.md`): dettaglio con **modello unico** (`src/content/model.js`: Media / Testo / Azioni opzionali, nessun layout per tipologia) e
  **trascrizione elastica** unica (`src/transcript/transcript.js`, usata da lettore, articoli e canzoni). Con orari: riga attiva con bordo + segno + `aria-current`, orario toccabile, scorrimento
  automatico che si ferma se si scorre a mano; senza orari: testo statico selezionabile, nessuna riga attiva né riproduzione per riga. Canzoni: «Incolla il testo» (resta sul dispositivo,
  `ih.lyrics`, fuori dallo schema condiviso) + audio solo se la fonte lo dà (enclosure); altrimenti «Apri sul sito». Selezione anche su più righe → «Invia alle bozze» + toast (frase, fonte, link).
  Layout: sotto 1100 px player sopra e trascrizione sotto, pannello della parola = foglio dal basso (anche tablet verticale: sostituisce il cassetto laterale); da 1100 px player al centro, trascrizione a destra
  (360 px = `--size-side`, il prompt diceva ~340) e pannello della parola che copre la colonna della trascrizione senza spostare nulla (per toccare un'altra parola lo si chiude). Il lettore ha ora «Apri su
  YouTube/sul sito» e «Aggiungi alle bozze». Rotte: i video YouTube e i salvati apribili restano su `#leggi/<id>` (il lettore = Media + Testo a orari), gli altri su `#contenuto/<id>`. Test: 616 unitari
  (`tests/content-model.test.js`), `npm run e2e:content` (37) e tutte le suite e2e verdi (reader 62, feed 28, board 42, article 19, thumbs 13, library 30, settings 28, nav 35, sync 11, offline 6, youtube 8, bridge 7).
  Da sapere: le parole ora sono `span[role=button]` (non più `button`) per poter selezionare il testo. Aperto: ripubblicare `supabase functions deploy feed`; non provato su telefoni reali.
- FASE 5 – Bozze verso Hanzi (2026-12-11, `docs/library.md`): data e ora di creazione sempre visibili nelle bozze; «Invia a Hanzi» (singola o selezione) con riconoscimento automatico
  (carattere, pinyin con toni, inglese provvisorio da CC-CEDICT, frase d'esempio dal contesto), «Copia per IA» + «Incolla risposta» (formato fisso, errori chiari, nessun salvataggio parziale), campi
  in `drafts.extra.fields` → `lexical_items.extra.hanzi` riempiendo solo i vuoti, `drafts.extra.sent_at`, invio idempotente col motore di sincronizzazione esistente, nessuna entità nuova né migrazione.
  Test: 632 unitari (`tests/send-hanzi.test.js`), `npm run e2e:send` (14).
- Impostazioni › «Dettagli da affinare» (2026-12-11, `docs/settings.md`): lista di attività a carico dell'utente (A1–A8: ripubblicare `feed`, chiave pubblica nell'app, ruotare la chiave segreta,
  migrazioni, GitHub Pages, funzione `youtube`, reinstallare l'APK, prova su telefono reale), salvata solo sul dispositivo (`ih.todos`), con data, «Dettagli», «Copia comando» ed eliminazione con conferma.
  Test: 640 unitari, `npm run e2e:todos` (6).
- FASE 6 + Tappa 2 (2026-12-11, `docs/sync.md`): sbloccata da Andrea. Lavoro nel repository `hanzi`, PR #2 (branch `feature/tappa-2-lexical-items`), **non unita**: il merge lo decide Andrea. Hanzi legge `lexical_items` e `drafts` in sola
  lettura e porta nelle Bozze le parole inviate (data e ora di creazione, categoria, tag, traduzione italiana distinta dall'inglese provvisorio), chiave naturale caratteri + pinyin senza toni, nessun doppione, lapidi rispettate.
  Nessuna modifica allo schema condiviso; `schemaVersion` di Hanzi 13 (campi facoltativi) con backup e test di migrazione. Test in Hanzi: 131 unitari, 151 verifiche e2e. Aperto: provare con il progetto Supabase reale (RLS), telefono reale;
  `legacy_card_id` non riscritto (un solo scrittore per dato).
- Feed: tasto «+» e messaggi di errore (2026-12-11, `docs/feeds.md`): «+» nell'intestazione del Feed (`aria-label` «Aggiungi una fonte») apre il pannello «Nuova fonte RSS» (foglio dal basso su telefono, sopra il feed da 640 px;
  Annulla/Esc/aggiunta lo chiudono e il focus torna sul «+»; `src/feed/sheet.js`). «Aggiungi fonte RSS» in «Fonti e link» resta e apre lo stesso pannello. Messaggi per `not_deployed` (voce A1), `unauthorized` (voce A2),
  `not_configured`, `network`, `not_a_feed`, ciascuno con «Riprova» e pannello aperto; gli indirizzi http non sono bloccati dal modulo, se la funzione li rifiuta il messaggio spiega il motivo. «Aggiorna» ora è nell'intestazione.
  Test: 650 unitari (`tests/feed-sheet.test.js`), `npm run e2e:feed` (34, con flusso a 390×844, 404, tastiera, tablet e axe). Aperto: ripubblicare `feed` (A1); non provato con la funzione reale né su telefono.
  Nota: in `npm run e2e:board` due verifiche («alla fine tutti gli elementi», axe «light tablet orizzontale») falliscono a volte anche senza queste modifiche (miniature YouTube bloccate dalla rete della sandbox, tempi di scorrimento); ripetendo la suite passano.
- Feed: rotazione dei contenuti aperti (2026-12-12, `docs/feeds.md` «Rotazione», branch `feature/parte-feed-rotazione`, da unire a cura di Andrea): un contenuto aperto esce dal Feed e va in «Recenti» (interruttore «Feed | Recenti» con gli stessi filtri,
  ultima apertura per prima); non ricompare per il raffreddamento **globale** in Impostazioni › Contenuti (3–90 giorni, predefinito 14), poi torna in coda con «Già aperto il …». Stato «visto/ultima apertura» nell'archivio **locale** `ih.opened`
  (`src/feed/opened.js`; nessun campo dello schema, nessuna tabella condivisa toccata, nel backup), ordinamento e scadenza in `src/feed/rotation.js` (funzione pura, `now` passato dal chiamante). Scelte approvate da Andrea: raffreddamento globale;
  un contenuto aperto aggiornato dalla fonte resta aperto. Scelte mie, da confermare: i tornati in coda sono ordinati dall'apertura più lontana; restano anche in Recenti; «Recenti» mostra un solo esemplare dei duplicati tra fonti mentre il Feed
  continua a mostrarli come prima; si segna all'ingresso nel contenuto (qualunque via), non al tocco della card; «Per te» salta i contenuti in raffreddamento. Test: 27 unitari nuovi (`tests/feed-rotation.test.js`), `npm run e2e:rotation` (21); aggiornate
  le e2e feed/board/article/content che riaprivano lo stesso contenuto (ora da «Recenti», `tests/e2e/serve.cjs`); tutte le suite verdi (`npm run e2e`, 685 unitari, eslint, prettier). Aperto: nessuna sincronizzazione tra dispositivi (il Feed è locale).
- Ponte Interactive ↔ Hanzi (2026-12-12, `docs/sync.md`, `docs/hanzi-contract.md`; branch `fix/ponte-bozze-hanzi`, PR da unire a cura di Andrea): Salvati e Bozze spiegati nell'interfaccia; stato di ogni bozza (Non inviata / Inviata · da sincronizzare / Sincronizzata con Hanzi);
  dopo «Invia a Hanzi» si sincronizza subito e si dice com'è andata, con motivo leggibile se fallisce (`src/sync/reasons.js`) e «Sincronizza ora»; contratto dati documentato e provato (`tests/bridge-flow.test.js`: crea bozza → invia → sincronizza su PGlite,
  righe confrontate con `tests/fixtures/hanzi-contract.json`, lo stesso file è in `hanzi`). Lato Hanzi: PR #3 (sopra la #2, non unite). Causa di «+» e miniature assenti sul telefono: il Pages è aggiornato (workflow `Test e deploy` verde su `909ca8d`),
  ma l'APK installato è stato generato da `6e76ecc`, prima del «+» → rigenerare e reinstallare l'APK (le miniature poi dipendono anche da `feed` pubblicata, A1). Errore RLS su `user_data` in Hanzi: dedotto (sessione assente/scaduta), non osservato sul progetto reale.
- Pin nelle cartelle (2026-12-12, `docs/library.md`, `docs/feeds.md`; branch `feature/parte-pin-cartelle` da `main`, non committato): pressione lunga su una card del Feed → foglio dal basso con cartelle (conteggio pin), «Già qui», «+ Crea cartella» (cartella e pin in un passo).
  Alternative accessibili: pulsante cartella su ogni card e menu contestuale. Pin = riga di `collection_contents` (+ riga `contents` minima), nessuna entità o migrazione nuova, dedup per cartella, un contenuto in più cartelle.
  Raccolte › Cartelle ora è una griglia con copertina; apri cartella con pin e sottocartelle; rinomina, elimina (contenuti intatti), riordina con pulsanti. Scelte approvate da Andrea: nessun limite di cartelle; copertina = prima immagine, altrimenti segnaposto per tipologia
  (cartella vuota: riquadro neutro con icona); griglia = primo livello, foglio = elenco piatto con percorso. Scelte mie da confermare: «Già qui» è riga `aria-disabled` + messaggio (non un interruttore); i pulsanti cartella non hanno `aria-label` (nome = testo visibile, per axe); conteggio = solo pin diretti;
  le operazioni sulle cartelle ora emettono `ih:library-changed` (prima il badge del Feed restava vecchio). Le righe `contents` create da un pin restano anche se la cartella viene eliminata. Il branch non contiene il lavoro non committato di `feature/parte-feed-rotazione`: unendo i due, `src/feed/ui.js` e `src/app.js` possono andare in conflitto.
  Test: 683 unitari (`tests/pins.test.js` 17, `tests/longpress.test.js` 7), `npm run e2e:pins` (26) e tutte le altre suite e2e verdi tranne `thumbs`: 1 verifica («immagine che non si carica») fallisce anche su `main` intatto (rete della sandbox), non dipende da questa parte. `library.e2e.cjs` adattato alla griglia.
