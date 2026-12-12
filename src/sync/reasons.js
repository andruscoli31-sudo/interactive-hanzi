// Motivo leggibile di un errore di sincronizzazione (i messaggi grezzi arrivano da fetch o dal database).
// Una riga di `errors` ha la forma «tabella: messaggio». Ordine: dal più specifico al più generico.
const RULES = [
  [
    /row-level security|42501/i,
    'Il database ha rifiutato la scrittura: l’accesso all’account non è valido o è scaduto. Esci e accedi di nuovo in Impostazioni › Account e sincronizzazione.',
  ],
  [
    /401|403|jwt|invalid api key|unauthorized|not authenticated/i,
    'L’accesso all’account è scaduto o la chiave pubblica non è valida. Accedi di nuovo in Impostazioni › Account e sincronizzazione.',
  ],
  [
    /failed to fetch|networkerror|load failed|network|offline/i,
    'Non riesco a raggiungere il database. Controlla la connessione e riprova.',
  ],
  [
    /relation .* does not exist|42p01|PGRST205|schema cache|404/i,
    'Il database non ha ancora le tabelle previste: applica le migrazioni (Impostazioni › Dettagli da affinare, voce A4).',
  ],
  [
    /duplicate key|23505/i,
    'Esiste già una parola uguale nel database: la sincronizzazione la unirà al prossimo giro.',
  ],
];

/** @param {string|null|undefined} raw messaggio grezzo (es. «drafts: new row violates row-level security policy…») */
export function explainSyncError(raw) {
  const msg = String(raw ?? '').trim();
  if (!msg) return '';
  for (const [re, text] of RULES) if (re.test(msg)) return text;
  return `La sincronizzazione non è riuscita (${msg}).`;
}
