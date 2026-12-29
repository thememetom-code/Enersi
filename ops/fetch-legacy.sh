#!/bin/bash
# Read-only copy of the old app's PostgreSQL database (same server) into one JSON file:
#   {"<table>": [ {row}, ... ], ...}
# Connects as the read-only login "enersi_reader" (local socket, no password; every session is read-only),
# so this can never change the old app. Columns that login may not read (password hashes, the old
# settings table) are left out automatically. Numbers are written as text so no digits are lost.
# The whole file is taken in one statement, so it is one consistent moment of the old database.
set -euo pipefail
out="${1:-/srv/enersi-v2/imports/incoming.json}"
db="${LEGACY_DB:-enersi}"
reader="${LEGACY_READER:-enersi_reader}"
tmp="$out.part"
cd /
umask 077

q() { sudo -u "$reader" psql -X -q -At -v ON_ERROR_STOP=1 -d "$db" "$@"; }

# One SELECT over every table and column the reader may read.
query=$(q -c "
with cols as (
  select c.table_name, c.column_name, c.data_type, c.ordinal_position
  from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
  where c.table_schema = 'public'
    and has_column_privilege(current_user, format('public.%I', c.table_name), c.column_name, 'SELECT')
), per_table as (
  select table_name,
         string_agg(case when data_type in ('numeric', 'bigint', 'double precision', 'real')
                         then format('%I::text as %I', column_name, column_name) else format('%I', column_name) end,
                    ', ' order by ordinal_position) as sel
  from cols group by table_name
)
select 'select (' || string_agg(
         format('jsonb_build_object(%L, (select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select %s from public.%I) x))', table_name, sel, table_name),
         ' || ' order by table_name) || ')::text'
from per_table")
[ -n "$query" ] || { echo "the read-only login can read no tables" >&2; exit 1; }

q -c "$query" > "$tmp"
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert isinstance(d, dict) and d, "empty copy"' "$tmp"   # refuse a half-written copy
chown 1001:1001 "$tmp" 2>/dev/null || true   # the import container runs as uid 1001
mv "$tmp" "$out"
