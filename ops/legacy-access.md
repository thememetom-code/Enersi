# Read-only access to the old app (app.en-ersi.uz)

The nightly copy needs exactly one thing from the old server: to read `storage.json`.
This sets up a key that can do that and nothing else. Nothing on the old app changes:
no restart, no new software, its files are not touched. Undo = delete the `enersi-read` user.

Fill in three things first (ask whoever runs the old server):

| | Example | Yours |
| --- | --- | --- |
| `OLD_HOST` — address to SSH into | `app.en-ersi.uz` or an IP | |
| `APP_USER` — Linux user the old app runs as | `node` | |
| `STORAGE` — full path of storage.json | `/home/node/app/storage.json` | |

## 1. On the new live server (once it exists)

```bash
ssh-keygen -t ed25519 -N "" -C enersi-nightly-read -f /srv/enersi-v2/legacy_read_key
cat /srv/enersi-v2/legacy_read_key.pub      # copy this line for step 2
curl -s https://ifconfig.me               # this server's IP, for step 2
```

## 2. On the old server, as root

```bash
useradd --system --create-home --shell /bin/sh enersi-read
# enersi-read may run one command as the app's user: read storage.json. Nothing else.
echo 'enersi-read ALL=(APP_USER) NOPASSWD: /usr/bin/cat STORAGE' > /etc/sudoers.d/enersi-read
chmod 440 /etc/sudoers.d/enersi-read && visudo -c
install -d -m 700 -o enersi-read -g enersi-read ~enersi-read/.ssh
# One line: only from the new server's IP, and whatever is asked, it can only print storage.json.
echo 'from="NEW_SERVER_IP",restrict,command="sudo -n -u APP_USER /usr/bin/cat STORAGE" PASTE_PUBLIC_KEY' \
  > ~enersi-read/.ssh/authorized_keys
chown enersi-read: ~enersi-read/.ssh/authorized_keys && chmod 600 ~enersi-read/.ssh/authorized_keys
```

## 3. Back on the new server: test

```bash
ssh-keyscan OLD_HOST >> ~/.ssh/known_hosts
ssh -i /srv/enersi-v2/legacy_read_key enersi-read@OLD_HOST | head -c 300; echo   # starts with {
ssh -i /srv/enersi-v2/legacy_read_key enersi-read@OLD_HOST 'ls /'  | head -c 100   # still only storage.json
```

Then in `/srv/enersi-v2/.env`: `LEGACY_SSH=enersi-read@OLD_HOST` and `LEGACY_KEY=/srv/enersi-v2/legacy_read_key`.
