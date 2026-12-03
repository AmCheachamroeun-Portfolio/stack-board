#!/usr/bin/env bash
# Runs migrations, seed and pgTAP tests against a plain PostgreSQL 15+ server with pgTAP installed.
# Connection comes from the standard PG* variables. A throwaway database is created and dropped.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="stackboard_test_$$"
run() { psql -X -q -v ON_ERROR_STOP=1 -v dbname="$DB" -d "$DB" "$@"; }
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run -f tests/db/supabase-shim.sql
for file in supabase/migrations/*.sql; do run -f "$file" >/dev/null; done
run -f supabase/seed.sql >/dev/null
run -c 'create extension if not exists pgtap with schema extensions'
failed=0
for file in supabase/tests/*.sql; do
  echo "== $file"
  out=$(PGOPTIONS='-c search_path=public,extensions' psql -X -A -t -v ON_ERROR_STOP=1 -d "$DB" -f "$file" 2>&1) || { echo "$out"; failed=1; continue; }
  echo "$out" | grep -E '^(ok|not ok|#|1\.\.)' || true
  if echo "$out" | grep -qE '^not ok|Looks like'; then failed=1; fi
done
exit $failed
