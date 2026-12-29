# Read-only access to the old app (app.en-ersi.uz)

Since September 2026 the old app keeps its data in PostgreSQL on the same server
(host cluster `16/main`, database `enersi`). The nightly copy reads it through one login, made on
29 Dec 2026 with the owner's OK by `.github/workflows/legacy-reader.yml`:

- OS user and PostgreSQL role `enersi_reader`: no password, local socket only (peer login), so it
  cannot be used from outside the server.
- Every session is read-only (`default_transaction_read_only = on`).
- It may read every table in `public` except password data: on `users` only
  `id, seq, name, username, phone, role, status, created_at`; nothing in `settings`.
- Nothing else in the old app was changed. Undo: `DROP OWNED BY enersi_reader; DROP ROLE enersi_reader;`
  as `postgres` in database `enersi`, then `userdel enersi_reader`.

A table the old app adds later is not readable until `GRANT SELECT ON public.<table> TO enersi_reader;`
is run (with the owner's OK); until then the copy leaves it out and the report shows the type missing.

`ops/fetch-legacy.sh` turns the database into one JSON file, `{"<table>": [rows]}`, in one statement
(one consistent moment), numbers as text. The rest of the import treats it like the old storage.json.
