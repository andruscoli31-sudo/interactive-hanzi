// Voci iniziali di «Dettagli da affinare» (data di creazione 2026-12-11 salvo dove indicato). Solo testo: nessun segreto.
// I segnaposto IL_TUO_PROJECT_REF e LA_TUA_CHIAVE vanno sostituiti dall'utente. Usare sempre la chiave sb_publishable_.
export const TODO_SEEDS = [
  {
    key: 'A1',
    title: 'Ripubblicare la funzione feed su Supabase',
    created: '2026-12-11',
    steps: [
      {
        text: 'Dal terminale, nella cartella del repository, aggiorna il codice.',
        cmd: 'git pull origin main',
      },
      { text: 'Accedi a Supabase.', cmd: 'npx supabase login' },
      {
        text: 'Collega il progetto (sostituisci IL_TUO_PROJECT_REF).',
        cmd: 'npx supabase link --project-ref IL_TUO_PROJECT_REF',
      },
      {
        text: 'Facoltativo, consigliato: imposta la chiave pubblica della funzione (sostituisci LA_TUA_CHIAVE).',
        cmd: 'npx supabase secrets set APP_PUBLIC_KEY=sb_publishable_LA_TUA_CHIAVE',
      },
      { text: 'Pubblica la funzione.', cmd: 'npx supabase functions deploy feed' },
      {
        text: 'Se dà errore JWT, pubblica senza la verifica JWT del gateway.',
        cmd: 'npx supabase functions deploy feed --no-verify-jwt',
      },
      {
        text: 'Verifica: la risposta deve iniziare con {"ok":true',
        cmd: 'curl -H "apikey: sb_publishable_LA_TUA_CHIAVE" "https://IL_TUO_PROJECT_REF.supabase.co/functions/v1/feed?mode=feed&url=https://feeds.bbci.co.uk/zhongwen/simp/rss.xml"',
      },
      { text: 'Usa sempre la chiave sb_publishable_, mai sb_secret_ o service_role.' },
    ],
  },
  {
    key: 'A2',
    title: 'Inserire la chiave pubblica nell’app',
    created: '2026-12-11',
    steps: [
      { text: 'Apri Impostazioni › Account e sincronizzazione.' },
      { text: 'Incolla la chiave sb_publishable_ e salva.' },
      { text: 'Vai in Feed e premi «Aggiorna».' },
    ],
  },
  {
    key: 'A3',
    title: 'Ruotare la chiave segreta esposta nel repository',
    created: '2026-12-09',
    steps: [
      { text: 'Nella dashboard Supabase apri la sezione API Keys.' },
      { text: 'Genera una nuova chiave segreta e revoca la vecchia.' },
      { text: 'Non inserirla mai nel frontend o nell’app.' },
    ],
  },
  {
    key: 'A4',
    title: 'Applicare le migrazioni del database',
    created: '2026-12-09',
    steps: [
      { text: 'Crea il progetto Supabase se non esiste.' },
      {
        text: 'Nell’SQL Editor applica il file supabase/applica-tutto.sql, come descritto in docs/supabase-setup.md.',
      },
    ],
  },
  {
    key: 'A5',
    title: 'Attivare GitHub Pages',
    created: '2026-12-09',
    steps: [{ text: 'Su GitHub: Settings → Pages → Source: GitHub Actions.' }],
  },
  {
    key: 'A6',
    title: 'Pubblicare la funzione youtube',
    created: '2026-12-09',
    steps: [
      { text: 'Crea una chiave YouTube Data API v3 nella Google Cloud Console.' },
      {
        text: 'Imposta la chiave come segreto del server.',
        cmd: 'npx supabase secrets set YOUTUBE_API_KEY=...',
      },
      {
        text: 'Pubblica la funzione (docs/supabase-setup.md §8).',
        cmd: 'npx supabase functions deploy youtube',
      },
    ],
  },
  {
    key: 'A7',
    title: 'Reinstallare l’APK',
    created: '2026-12-11',
    steps: [
      {
        text: 'Su GitHub apri l’ultima esecuzione del workflow APK e scarica l’APK dalla sezione Artifacts.',
      },
      { text: 'Installalo sul telefono.' },
    ],
  },
  {
    key: 'A8',
    title: 'Prova su telefono reale',
    created: '2026-12-11',
    steps: [
      {
        text: 'Prova feed, dettaglio, trascrizione e bozze su un telefono vero, con la Dynamic Island.',
      },
      { text: 'Annota ciò che non funziona.' },
    ],
  },
];
