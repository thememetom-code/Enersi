# Where the code stands against the plan

First checked on 1 January 2027 against `docs/plan.md`, the rebuild plan copied from the Claude Doc on that day. Updated the same day after the stage 1 work below.

## Stage order

- The code now uses the plan's stages. It no longer says "Phase 0: Foundation".
- What's built is **stage 1 (rules and lists)** and **stage 2 (database and nightly copy)**.
- Stage 3 (cash) starts only after two things:
  - you approve the stage 1 rules in writing;
  - the stage 2 check shows the old and new balances match.

## Done in stage 1 (1 January 2027)

| Plan asks for | Now in the app |
| --- | --- |
| Three cost destinations | **Cost centres** per company, on the **Йўналишлар ва турлар** (Destinations and types) page. The starting list is workshop (Ko'k Terak, Metal Flow), office, transport and management. Projects are the second destination. Work orders come in stage 6 |
| Every active project has a head | **Projects** page with a head, type (installation, production or both), manager, region and site address. A count shows the active projects with no head |
| Expense and other-income types | The 12 expense types and 3 income types from the plan, plus "Other expense" and "Other income", which need a comment. Each type says where the cost may go. The owner and accountant edit them, the cashier only sees them, and old types are archived |
| A kassa shared by several companies | On the same page, you pick which companies share each kassa. Taking a company off keeps it in history |
| IKPU on catalog items | 17 digits. The nightly copy brings it from the old app's `standard_code` and reports wrong codes |
| Roles | **Brigade leader**, **director** and **staff** added, with starting rights you can change on the roles page. `production_manager` (the plan's "head of production") and `purchaser` (the plan's "buyer") stay, because the plan's flows use them |
| Project kind and manager from the old app | Copied each night, and only when the old app has a value, so a value set here isn't wiped. Unknown kinds are reported |

## Still open in stage 1

1. **Charts of accounts and accounting policy.** The plan wants both the NAS 21 chart and the Ministry's IFRS-style chart. This is waiting for the accountant to send each company's policy and 1C chart.
2. **Edit, cancel and reopen rights.** The shared rules are:
   - drafts can be edited freely;
   - approved documents are cancelled with a reason and reversed;
   - closed periods need a recorded reopening;
   - a big cancellation needs a second person.

   These are built with the first documents, in stage 3, because no documents exist yet. Today's rights per role and area are view, create, approve and change-approved.
3. **Telegram approvals.** Requests go to the project head and the company head, the first decision counts, and each head approves only their share. This needs a link between a Telegram account and a user, and comes with purchasing (stage 4). The project head needed for it is in place now.
4. **Rights for the management module, the official module and the reconciliation view.** These come with stage 3.
5. **Sheet sizes and part sizes in recipes.** These come with production (stage 6).

## Lists: search, filters, export, import (1 January 2027)

The owner's standing request, now a rule in `CLAUDE.md`: every list page gets search, filters, sorting and export to Excel and CSV, and import where it makes sense.

| Page | Done |
| --- | --- |
| Partners | Search by name, tax number, phone and address. Filters for type (customer, supplier, both, none), tax number present or missing, and active, archived or all. Sorting by name or tax number. Export to Excel and CSV. Import matches by tax number, then by name |
| Catalog | Search by name, code and IKPU. Filters for category (including "no category"), unit, IKPU present or missing, and status. Sorting by name, code or category. Export to Excel and CSV. Import matches by code, then by name. The category must already exist, and the base unit never changes |
| Projects | Search by name, manager and address. Filters for status (active, finished, archived), company, type, head (including "no head"), and region. Sorting by name, company or status. Export to Excel and CSV. Import only fills in type, head, manager, region and site address on existing projects, in the companies where the person has the right. Projects themselves still come from the old app. Only the person who uploaded a project file sees its preview |
| Users and roles | Search by name, email and phone. Filters for role, company, 2FA code on or off, and status (active, locked, archived). Sorting by name, login or last sign-in. Export to Excel and CSV, with no passwords or codes. No import, because accounts need their own password and 2FA |
| Change history | A new filter for the kind of change (created, changed, archived, restored). Export to Excel and CSV of the filtered view, up to 50,000 rows |
| Nightly copy report | Search, and filters for differences only or matches only and for the kind of check. Export of one night's checks |
| Companies and investors, destinations and types | Short setup lists edited on the page, so only an Excel export: one file with a sheet for each table |

Left out on purpose: the partner duplicates and catalog unit problems queues (short work lists), and detail pages.

Still to do: the cash pages on the stage 3 branch (ledger, loans, openings, debts between companies, bank lines) get the same tools before that branch is merged. Every export is logged in `core.data_exports`; there is no page that shows the log yet.

## Stage 2 (database and copy)

- **Official status** (posted, documents pending, no documents) goes on each money record when the cash tables are built in stage 3, so nothing has to be rebuilt.
- **Copy source:** the plan still says the copy reads `storage.json`. The old app now uses PostgreSQL, and the nightly copy reads that database read-only. **The plan needs this fix, not the code.**
- **Balances match:** the import compares cash balances and partner debts for reference only. They become pass/fail once stage 3 has ledgers.
- **Off-server backup:** backups run, but they stay on the server until the storage bucket is set up.

## Already matching

- PostgreSQL, Drizzle, change history with a screen, nightly copy, and releases from GitHub.
- One login per person, Cyrillic and Latin, colour themes, and hidden card numbers.
- Lists are archived, never deleted.
- Company details and bank accounts keep their history by date.
