# Da fare: Andrea

Le due app funzionano già senza nessuno di questi passi. Ogni passo accende qualcosa in più, e l'app se ne accorge da sola. Il punto 1 viene prima di tutto.

## 1. Sostituire la vecchia chiave segreta (5 minuti)

Una chiave segreta del **vecchio** progetto Supabase è rimasta nella storia pubblica di questo repository (file `src/config.js`, commit `67e237d`). Chiunque può averla copiata: va annullata. Toglierla dalla storia non basta.

1. Apri <https://supabase.com/dashboard/project/efbbdrjjtebllokjvvxb/settings/api-keys> ed entra con il tuo account.
2. Nella scheda **API Keys** guarda il riquadro **Secret keys**: c'è una chiave che inizia con `sb_secret_BcyQ`.
3. Premi **New secret key**, scrivi il nome `nuova`, conferma. Non copiarla da nessuna parte: nessuna app la usa.
4. Accanto alla chiave che inizia con `BcyQ` apri il menu con i tre puntini, scegli **Delete** e conferma.

Fatto quando la chiave `BcyQ…` non compare più. I dati del vecchio progetto restano dove sono.

## 2. Accendere la sincronizzazione tra dispositivi (5 minuti)

1. In Hanzi Studio, sul dispositivo con l'archivio più completo: **Impostazioni**, **Dati e backup**, scarica un backup. È la tua rete di sicurezza.
2. Apri il file [supabase/hanzi-comune.sql](supabase/hanzi-comune.sql) e premi il pulsante con i due quadratini in alto a destra («Copy raw file»).
3. Apri <https://supabase.com/dashboard/project/qqwxapradwugwtqttzyg/sql/new> (il progetto di **Studio**).
4. Incolla e premi **Run**. Deve comparire «Success».
5. In Studio apri **Impostazioni**, **Interactive e dispositivi**, **Sincronizza ora**. Quando dice «Tutto aggiornato», apri Studio sul secondo dispositivo ed entra con lo stesso account.

Il file aggiunge tabelle nuove e non tocca quelle esistenti. Se lo esegui due volte non succede niente di male.

## 3. Permettere l'accesso anche da Interactive e dall'APK (2 minuti)

1. Apri <https://supabase.com/dashboard/project/qqwxapradwugwtqttzyg/auth/url-configuration>.
2. In **Redirect URLs** premi **Add URL** e aggiungi, uno per volta:
   - `https://andruscoli31-sudo.github.io/interactive-hanzi/**`
   - `hanzi://accesso`
3. Controlla che ci sia già `https://andruscoli31-sudo.github.io/hanzi-studio/**`. Se manca, aggiungilo.
4. Premi **Save**.

Nel sito, se entri in una app sei già dentro anche nell'altra.

## 4. Ricerca su YouTube e anteprima dei link (15 minuti, facoltativo)

Senza questo passo i canali, le novità e i link di YouTube incollati funzionano già. Si aggiungono la ricerca dentro l'app e la lettura dei siti che aggiungi tu.

**La chiave di YouTube, gratuita:**

1. Apri <https://console.cloud.google.com/apis/library/youtube.googleapis.com>, scegli o crea un progetto e premi **Abilita**. Se chiede una carta di credito, fermati: non serve.
2. A sinistra **Credenziali**, **Crea credenziali**, **Chiave API**. Copiala.
3. Premi sul nome della chiave: in **Restrizioni API** scegli **Limita chiave** e seleziona solo **YouTube Data API v3**. Salva.

**Le due funzioni:**

4. Apri <https://supabase.com/dashboard/project/qqwxapradwugwtqttzyg/functions/secrets>. Nome `YOUTUBE_API_KEY`, valore la chiave appena copiata. Salva. Non scriverla in nessun altro posto.
5. Apri <https://supabase.com/dashboard/project/qqwxapradwugwtqttzyg/functions>, **Deploy a new function**, **Via Editor**.
6. Scrivi il nome `youtube`, cancella il testo di esempio, incolla tutto [supabase/da-incollare/youtube.ts](supabase/da-incollare/youtube.ts), premi **Deploy**.
7. Nella pagina della funzione, scheda **Details**, spegni **Verify JWT** e salva.
8. Ripeti i punti 5, 6 e 7 con il nome `feed` e il file [supabase/da-incollare/feed.ts](supabase/da-incollare/feed.ts).

Il limite gratuito di YouTube è di 100 ricerche al giorno. L'app riusa le risposte per 24 ore e, se il limite finisce, lo dice.

## 5. Installare le app sul telefono

**Il modo consigliato, dal browser** (si aggiorna da sola):

1. In Chrome sul telefono apri <https://andruscoli31-sudo.github.io/hanzi-studio/>, menu con i tre puntini, **Aggiungi a schermata Home**, **Installa**.
2. Fai lo stesso con <https://andruscoli31-sudo.github.io/interactive-hanzi/>.

Su iPhone: Safari, pulsante **Condividi**, **Aggiungi alla schermata Home**. Lì le due icone possono avere archivi separati: per farle parlare serve l'accesso (punti 2 e 3).

**L'APK unica con due icone** (solo Android, facoltativa). La prima, `hanzi.apk`, te l'ho mandata in chat: puoi aprirla subito sul telefono (punto 4). I punti da 1 a 3 servono per gli aggiornamenti.

1. Salva la chiave di firma. Ti ho mandato in chat due file: `chiave-base64.txt` e `password.txt`. Tienili anche in un posto sicuro: senza, le APK future non aggiornano quella installata.
2. Apri <https://github.com/andruscoli31-sudo/interactive-hanzi/settings/secrets/actions>, **New repository secret**: nome `CHIAVE_APK_BASE64`, valore il contenuto di `chiave-base64.txt`. Poi un secondo: nome `CHIAVE_APK_PASSWORD`, valore il contenuto di `password.txt`.
3. Apri <https://github.com/andruscoli31-sudo/interactive-hanzi/actions/workflows/apk.yml>, **Run workflow**. Dopo circa 10 minuti `hanzi.apk` è in <https://github.com/andruscoli31-sudo/interactive-hanzi/releases>.
4. Aprila sul telefono e permetti l'installazione da questa fonte.

L'APK e il browser hanno archivi separati: per avere gli stessi dati entra con lo stesso account (punto 2) oppure usa un backup. Se avevi la vecchia APK di Interactive resta installata a parte: scarica prima una copia dei suoi dati, poi in Interactive: **Io**, **Importa una copia**.

## 6. Prova sul telefono (10 minuti)

Queste cose non le ho potute provare su un telefono vero:

- [ ] Accesso con Google e con il link via email, dal sito e dall'APK.
- [ ] Un video di YouTube dentro l'app, con le parole toccabili sotto.
- [ ] La voce cinese. Se non parla: impostazioni del telefono, «Sintesi vocale», scarica il cinese.
- [ ] Un podcast che continua a schermo spento.
- [ ] La registrazione dello shadowing.
- [ ] Da YouTube o dal browser: **Condividi**, **Interactive Hanzi**.
- [ ] Una parola mandata a Studio e ritrovata nelle Bozze.

Se qualcosa non va, scrivimi cosa hai toccato e cosa è comparso.

## 7. Etichette sulle versioni archiviate (2 minuti, facoltativo)

I branch di archivio ci sono già e bastano. Da qui non ho il permesso di creare le etichette (tag):

1. <https://github.com/andruscoli31-sudo/interactive-hanzi/releases/new>: in **Choose a tag** scrivi `interactive-v1`, **Create new tag**, **Target** `archivio/interactive-v1`, **Publish release**.
2. <https://github.com/andruscoli31-sudo/hanzi-studio/releases/new>: tag `studio-prima-del-ponte-v0`, **Target** `archivio/studio-prima-del-ponte`, **Publish release**.

## 8. Rete di Claude Code (facoltativo)

Per questa sessione avevi aperto la rete dell'ambiente. Se preferisci richiuderla: impostazioni dell'ambiente su claude.ai/code, **Network access**.
