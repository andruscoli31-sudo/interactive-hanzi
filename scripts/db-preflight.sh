#!/usr/bin/env bash
# Esegue supabase/diagnostics/01_stato_attuale.sql in SOLA LETTURA e salva l'esito in docs/db-stato-iniziale.txt.
# La stringa di connessione NON va scritta in file né nei comandi salvati: passala come variabile d'ambiente.
#   export DATABASE_URL='postgresql://postgres:<password>@db.<progetto>.supabase.co:5432/postgres'
#   bash scripts/db-preflight.sh
set -euo pipefail
: "${DATABASE_URL:?Imposta DATABASE_URL (Project Settings → Database → Connection string) senza scriverla in un file.}"
out="docs/db-stato-iniziale.txt"
{
  echo "# Stato del database prima delle migrazioni — $(date -u +%Y-%m-%dT%H:%MZ)"
  echo "# Generato da scripts/db-preflight.sh (transazione read only, nessuna modifica)."
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/diagnostics/01_stato_attuale.sql
} > "$out"
echo "Report scritto in $out. Controlla la sezione 2: se compare «SÌ» fermati e chiedi, non applicare le migrazioni."
