# ENERSI

The new ENERSI at **https://new.en-ersi.uz**, built beside the old app (app.en-ersi.uz) and taking over one area at a time.
It follows the rebuild plan in [docs/plan.md](docs/plan.md), stages 0 to 8. Built so far: **stage 1 (rules and lists)**
and **stage 2 (database and nightly copy)** — logins and roles, companies and investors, partners, catalog with IKPU codes,
projects with their heads, cost centres, cash entry types, shared kassas, change history and the nightly copy of the old
app's data. Nobody enters money or stock here yet; that starts with stage 3 (cash). What is still open is in
[docs/plan-gaps.md](docs/plan-gaps.md).

Stack: TypeScript, Next.js 16, PostgreSQL 16 with Drizzle, Tailwind. Screens in Uzbek Cyrillic, with Latin per person.

## Run it on your computer

```bash
pnpm install
cp .env.example .env                       # set DATABASE_URL
pnpm db:migrate                            # numbered scripts in drizzle/
PASSWORD='choose-one' pnpm user:create --name "Your Name" --email you@example.uz --role owner
pnpm dev                                   # http://localhost:3000
pnpm import:legacy tests/fixtures/storage.sample.json   # invented sample data, to see the screens filled
```

The owner (and anyone who can approve money) sets up an authenticator app on first sign-in.

## Checks

```bash
pnpm typecheck && pnpm lint
pnpm test        # needs PostgreSQL; builds a fresh enersi_test database from the migrations
pnpm build && pnpm e2e --trace off   # browser test for sign-in
```

## Where things are

| Path | What |
| --- | --- |
| `src/db/schema/` | Tables (Drizzle). Areas: `core` (clean tables), `legacy` (old data as copied), `audit` (history) |
| `drizzle/` | Numbered database scripts. `0001` holds the rules: no deletes, change history triggers, no overlapping periods, shares ≤ 100% |
| `src/domain/` | Business rules, independent of screens: sign-in, permissions, companies, partners, catalog, history |
| `src/import/` | Nightly copy: `shape.ts` (**every guess about the old file**), `load.ts`, `clean.ts`, `checks.ts`, `run.ts` |
| `src/app/` | Screens |
| `src/lib/i18n/` | Screen texts (stored once in Cyrillic; Latin generated) |
| `src/lib/themes.ts` | The four colour themes |
| `ops/` | Server setup: compose file, nightly job, backups, restore test — see `ops/README.md` |
| `.github/workflows/` | `checks` on every change; `release` once a day after work hours |

## Rules the database enforces

- Records are never deleted (archive instead); `DELETE`/`TRUNCATE` on core tables raise an error.
- Every insert/update on core tables writes `audit.change_log` (who, when, each field's old and new value). A change coming from the app without a signed-in person is refused. Nobody can update, delete or truncate the history.
- Money is `numeric(20,2)` so'm, quantities `numeric(20,4)`; business dates are `date`, moments are `timestamptz` shown in Tashkent time.
- Every item has a fixed base unit with factor 1; conversions are fixed once set.
- Investor shares, company details and bank accounts are dated periods that never overlap; shares in a company never pass 100% on any day.
