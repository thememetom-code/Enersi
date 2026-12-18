# Running ENERSI on a server (staging and live)

**Nothing here has been run yet.** Each step that touches a server or the old app needs the owner's go-ahead.

Both staging and live run on their own Contabo servers (German region), apart from the old app's server.

| | Address | DNS |
| --- | --- | --- |
| Live | **https://new.en-ersi.uz** | A record exists; must point at the live server's IP before the first start |
| Staging | https://staging.new.en-ersi.uz (suggested) | not created yet |
| Old app | app.en-ersi.uz | untouched |

Each server's `APP_DOMAIN` decides the HTTPS certificate, the links in alerts and the morning report, and the name in
people's authenticator app ("ENERSI" on live, "ENERSI (staging.new.en-ersi.uz)" on staging, so the two never get mixed up).

## One-time setup per server

1. Install Docker. Create `/srv/enersi`, copy `compose.yml`, `init-roles.sh`, `nightly.sh`, `fetch-legacy.sh`, `backup.sh` there.
2. Write `/srv/enersi/.env`:
   ```
   APP_IMAGE=ghcr.io/<owner>/<repo>:<tag>
   APP_DOMAIN=new.en-ersi.uz    # staging: its own name
   ACME_EMAIL=...               # Let's Encrypt expiry notices
   DB_OWNER_PASSWORD=...        # migrations only
   APP_DB_PASSWORD=...          # the app's own role: cannot change tables or history
   ALERT_TELEGRAM_BOT_TOKEN=... # error alerts and the morning report
   ALERT_TELEGRAM_CHAT_ID=...
   LEGACY_SSH=user@old-server   # read-only copy of storage.json
   LEGACY_KEY=/srv/enersi/legacy_read_key
   BACKUP_REMOTE=backup@backup-host:/srv/enersi-backups
   ```
3. `docker compose up -d` (runs migrations first), then create the first owner:
   `docker compose run --rm --entrypoint node migrate node_modules/tsx/dist/cli.mjs scripts/create-user.ts --name "..." --email ... --role owner`
4. HTTPS comes from the `proxy` service (Caddy, `Caddyfile`): open ports 80 and 443 in the firewall and keep everything
   else closed except SSH. The certificate is issued on first start, so the DNS record must already point at this server.
5. Install `enersi-import.service` / `.timer` into `/etc/systemd/system`, `systemctl enable --now enersi-import.timer`.
6. Cron for backups: `15 3 * * * /srv/enersi/backup.sh`; on the backup server: `0 5 * * * prune-remote.sh`.

## Old app access (once)

The nightly copy reads `storage.json` over SSH with a key that can only `cat` that one file
(see `fetch-legacy.sh`). Adding that key to the old server is the one change on the old server; it needs the owner's approval.

## Backups

Nightly `pg_basebackup` plus continuous WAL archiving, both copied to a different server:
restore to any minute of the last 7 days; 30 daily and 12 monthly copies.
Once a month run `restore-to-staging.sh` on **staging** and write the time it took in `restore-log.md`.

## Releases

GitHub Actions `release` builds the image, deploys to staging, then to live after approval on the `live` environment.
After each deploy the workflow opens `/sign-in` on the real address; set the GitHub variables
`STAGING_DOMAIN` and `LIVE_DOMAIN` (defaults to new.en-ersi.uz).
Roll back: run `release` by hand with an earlier `image_tag`. Database scripts only add, so an older app runs on a newer database.
