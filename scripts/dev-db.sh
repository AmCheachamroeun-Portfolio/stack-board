#!/usr/bin/env bash
# Builds a persistent plain-PostgreSQL copy of the schema (with the Supabase shim) for inspection.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${1:-sbdev}"
dropdb --if-exists "$DB" && createdb "$DB"
psql -X -q -v ON_ERROR_STOP=1 -v dbname="$DB" -d "$DB" -f tests/db/supabase-shim.sql
for file in supabase/migrations/*.sql supabase/seed.sql; do psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$file" >/dev/null; done
