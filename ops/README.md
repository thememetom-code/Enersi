# Running ENERSI on the server

The new ENERSI runs **on the same Contabo server as the old app**, beside it and kept apart:

| | Address | Where |
| --- | --- | --- |
| New app | **https://new.en-ersi.uz** | `/srv/enersi-v2`, Docker project `enersi-v2`, app on `127.0.0.1:8092` (the port the existing nginx site already uses) |
| Old app | app.en-ersi.uz | unchanged |

How the two are kept apart:
- The new app, its database and the nightly job run in their own containers with memory caps (`DB_MEM`, `APP_MEM`, `IMPORT_MEM`),
  so they cannot use up the old app's memory. The new database opens no port.
- Ports 80/443 stay with nginx, which already has a `new.en-ersi.uz` site pointing at `127.0.0.1:8092`; no nginx file is edited.
- The old app moved from `storage.json` to PostgreSQL in September 2026; the nightly copy has to read that database
  (read-only login) before it is switched on. Not installed yet.
- No staging server for now. Releases run by hand only, after the owner says yes.

## GitHub settings

Secrets (Settings → Secrets and variables → Actions): `SERVER_HOST`, `SERVER_USER` (usually `root`), `SERVER_SSH_KEY` (private half of a key whose public half is in root's authorized_keys; the server allows no password logins),
`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `OWNER_PASSWORD`. Variables: `OWNER_EMAIL`, `OWNER_NAME`.
Database passwords are made on the server during setup and never leave it.

## Workflows (all run by hand)

1. `server-check`: read-only look at the server (ports, web server, memory, disk, Docker). Changes nothing.
2. `server-setup`: makes `/srv/enersi-v2`,
   writes `/srv/enersi-v2/.env` (database passwords made on the server) and checks the nginx site points at 8092.
   Changes nothing outside `/srv/enersi-v2`. The first `release` then saves the old enersi-new database to `replaced/`,
   stops (does not delete) its containers, starts the new app and creates the owner login.
3. `release`: builds the app, migrates the database, restarts only the new app. Roll back: run it with an earlier `image_tag`.

## `/srv/enersi-v2/.env`

```
APP_IMAGE=ghcr.io/<owner>/enersi-v2:<tag>
APP_DOMAIN=new.en-ersi.uz
APP_PORT=8092
DB_OWNER_PASSWORD=...        # made on the server
APP_DB_PASSWORD=...          # made on the server; the app's role cannot change tables or history
ALERT_TELEGRAM_BOT_TOKEN=... # same bot as the old app; messages start with "ENERSI:"
ALERT_TELEGRAM_CHAT_ID=...
LEGACY_FILE=/path/to/storage.json
BACKUP_REMOTE=...            # off-server backup place, still to choose
```

## Backups

Nightly `pg_basebackup` plus continuous WAL archiving, copied **off this server** (`BACKUP_REMOTE`):
restore to any minute of the last 7 days; 30 daily and 12 monthly copies. With both apps on one server this matters more:
a lost server must not take both apps' data with it. Once a month run a restore test and log it in `restore-log.md`.

If the new app ever moves to its own server, `legacy-access.md` describes read-only access to the old app's file over SSH,
and the `proxy` service (Caddy, profile `own-proxy`) gives HTTPS without another web server.
