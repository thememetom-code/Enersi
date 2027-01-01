# ENERSI (new app) — rules for anyone working here

## Never change the old app

**Never change anything in the old ENERSI app (app.en-ersi.uz): its code, its repository, its server files, its database or its settings.** This is the owner's rule.

- The new app only **reads** the old app's database. It does this through the read-only login `enersi_reader`, which can't write and can't read passwords or settings (see `ops/legacy-access.md`).
- Nothing in this repository may write to the old database or deploy to the old app.
- If a task seems to need a change there, stop and ask the owner. Don't work around it.

## Ask before deploying

- Ask the owner in chat before every release to new.en-ersi.uz.
- Releases run only when started by hand (the `release` workflow). Its daily schedule stays off until the repository variable `RELEASES_ENABLED` is `true`, and that is the owner's decision.
- Work on a branch, and merge to `main` when the owner agrees.

## Where things are

- `docs/plan.md`: the rebuild plan (stages 0 to 8). This is the source of truth.
- `docs/plan-gaps.md`: where the code stands against the plan, and what is still open.
- `docs/foundation-spec.md`: the first spec (18 Dec 2026). The plan's stages 1 and 2 replace its phase names.
- `docs/mockups/`: the design mockups (`*.dc.html` artboards). They set the look: navy sidebar, Inter, Uzbek Cyrillic.
- `ops/`: the server, nightly copy, backups and releases.

## Checks before a commit

Start the local Postgres first with `pg_ctlcluster 16 main start`, then run:

```
pnpm typecheck && pnpm lint && pnpm test
```
