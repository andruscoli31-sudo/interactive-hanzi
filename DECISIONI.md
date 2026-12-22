# Decisioni

Scelte fatte durante la costruzione di Interactive Hanzi 2 (dicembre 2026), con il motivo. Le prime otto vengono dalle risposte di Andrea, le altre sono scelte mie.

## Decise insieme

1. **Un solo progetto Supabase, quello di Studio.** Il vecchio progetto di Interactive resta com'è; i suoi dati si importano da Io, Account.
2. **I dati della prima versione migrano da soli** dal browser, oppure dal file di backup. Le chiavi vecchie non si toccano.
3. **Una sola APK con due icone**, così le due app hanno la stessa origine e il ponte funziona anche lì.
4. **Studio su più dispositivi**: i ripassi si sommano, per i testi vince l'ultima versione con cronologia, copia di sicurezza prima della prima sincronizzazione.
5. **Contenuti raccolti da GitHub Actions** ogni 4 ore, senza server.
6. **Un solo file SQL** da incollare (`supabase/hanzi-comune.sql`).

## Design

7. **La casa del tè.** Tra tre direzioni disegnate (rivista illustrata, casa del tè, sera al mercato) ho scelto questa: ha un carattere suo accanto al quaderno di Studio e mette l'immagine al centro. Segni: porta della luna, insegna verticale, sigillo tondo 茶, verde giada e cachi.
8. **Cinque temi di colore**, ognuno di giorno e di sera, tutti con contrasto WCAG AA provato dai test.
9. **Lo stato delle parole è una linea** (continua, tratteggiata, puntinata) e non un colore: si distingue anche senza vedere i colori.

## Dati e ponte

10. **Database del ponte separato** (`hanzi-ponte`): nessuna delle due app apre l'archivio dell'altra.
11. **Casella in sola aggiunta**, protetta anche sul server: nemmeno un errore dell'app può cambiare un arrivo già scritto.
12. **Freno alle eliminazioni**: se spariscono più di 50 righe e più del 30% dell'archivio, la sincronizzazione si ferma e chiede. È più probabile un guasto che una scelta.
13. **Un altro account sullo stesso dispositivo** non mescola i dati: si ferma e chiede.
14. **Chiave pubblica nel codice**: è fatta per stare nell'app; la protezione sono le regole del database.

## Contenuti

15. **Catalogo non versionato**: contiene titoli ed estratti delle testate, quindi si genera a ogni pubblicazione.
16. **Solo titoli con caratteri cinesi** nelle novità. I canali con titoli in inglese restano nella Libreria.
17. **Gli articoli mostrano titolo, estratto e link**; il testo completo c'è solo se lo incolli.
18. **YouTube solo nel riquadro visibile**, mai in sottofondo: lo chiedono le sue condizioni. In sottofondo vanno podcast e voce.
19. **Niente testi delle canzoni nell'app**: si chiedono a LRCLIB dal tuo dispositivo, o li incolli.
20. **Letture graduate e storie dei chengyu scritte con AI**, dichiarate come tali. Non le ha rilette un madrelingua.
21. **Significati del dizionario in inglese** (CC-CEDICT): non esiste un dizionario italiano libero della stessa ampiezza. L'italiano arriva dalle schede di Studio o da «Copia per AI».
22. **Percentuale di parole conosciute**: contano le parole consolidate o in studio, più quelle sotto il livello che dichiari. Senza schede in Studio è quindi una stima.

## Tecnica

23. **React, Vite, TypeScript, Dexie**, come Studio: il codice del ponte è lo stesso file.
24. **Cache del service worker con nome proprio**, perché Studio è sulla stessa origine.
25. **Accesso «implicit»**: è l'unico che permette di aprire il link dell'email su un browser diverso da quello che l'ha chiesto.
26. **Font Kai caricato solo se scelto**: pesa molto.

## Collegamento con Studio e APK

27. **I ripassi si sommano.** Studio passa da «un solo dispositivo primario» a dispositivi alla pari: le risposte si uniscono e gli stati si ricalcolano in ordine di data. È la regola che la specifica di Studio indicava come punto d'arrivo.
28. **L'inglese del dizionario non diventa mai traduzione italiana.** Una parola accettata senza italiano resta tra le bozze, con l'inglese indicato come tale.
29. **Si torna alla stessa carta.** Uscendo a metà ripasso Studio salva le carte che restano e le risposte già date, per 6 ore.
30. **Una APK, due icone, nuovo identificativo** (`app.hanzi.insieme`): stessa origine per le due app, quindi il ponte funziona come sul sito. La vecchia APK resta installata a parte con i suoi dati.
31. **La chiave di firma sta nei segreti di GitHub**, non nel repository. Senza chiave l'APK si compila ma non si pubblica: una firma casuale impedirebbe gli aggiornamenti.
32. **Nell'APK niente service worker**: i file sono già sul telefono. Le novità si leggono dal sito.
