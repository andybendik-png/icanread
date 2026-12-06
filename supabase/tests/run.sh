#!/usr/bin/env bash
# Runs the migration + security tests against a throwaway database on a local Postgres.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="laesehelt_test_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/supabase_stub.sql
for m in migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$m"; done
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/security_test.sql 2>&1 | grep -E 'PASS|FAIL|ERROR|ALL SECURITY' | sed 's/^psql:[^ ]* NOTICE:  /  /'
