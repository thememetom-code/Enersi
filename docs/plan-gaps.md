# Where the code no longer matches the plan

Checked on 1 January 2027, against `docs/plan.md` (the ENERSI rebuild plan, copied from the Claude Doc on 1 January 2027). No code was changed.

## Stage order

| | Code today | Plan now |
| --- | --- | --- |
| Name of the built part | "Phase 0: Foundation" (README.md) | Stages 0 to 8. Stage 0 is a change in how the team works in the old app, with no code. What is built maps to **stage 1 (rules and lists)** and **stage 2 (database and copy)** |
| What comes next | "Phase 2" is cash ledgers (comment in `src/db/schema/catalog.ts`) | Stage 3 is cash, but only after stage 1 is approved by the owner in writing and stage 2 shows old and new balances match |
| Projects and production | Earlier plan: production before projects | Projects and installation (stage 5) come before production (stage 6) |

## Stage 1 (rules and lists): missing from the code

1. **Cost destinations.** Every cost needs an installation project, a production work order or an internal cost centre (workshop, office, transport, management). There is no cost-centre list and no work-order table yet.
2. **Project fields.** Projects have only company, name, region and district. The plan needs: type (installation, production, or both), a **head** (required for every active project), site address and responsible manager.
3. **Project balances, not cash boxes.** Cash accounts exist with owner "company / shared / founder". The plan adds: a kassa shared by several chosen companies, with each company's share of the balance, and a separate kassa for the owner's own work.
4. **Expense and other-income types.** The 12 starter expense types and 3 income types, each saying where the cost goes, aren't in the code.
5. **Editing and deleting rules.** Lists already archive instead of delete, which matches. Missing: the shared rules for drafts, approved documents (cancel with a reason and reversal, then a corrected copy) and closed periods with a recorded reopening.
6. **Permissions.** The code gives each role view, create, approve and change-approved per area. The plan asks for edit, cancel and reopen rights per company, a second person for big cancellations, and the rights for the management module, the official module and the reconciliation view.
7. **Roles.** Missing: **brigade leader** (own brigade only, no money amounts), **director** (signs Didox documents) and **staff** (own pay and advances). `production_manager` and `purchaser` exist in the code but aren't in the plan's role list. Either keep them or rename them.
8. **Accounting lists.** Missing: the NAS 21 chart of accounts and the Ministry's IFRS-style chart side by side, the accounting policy settings, and the **IKPU code** on catalog items. Partners already have tax IDs. The accountant still has to send a copy of each company's policy and 1C chart.
9. **Approvals in Telegram.** The approval rules table has area, action, company, amount and checker role. The plan routes each request to the project head and the company head, where the first decision counts and each head approves only their share. This needs a link between a Telegram account and a user, which doesn't exist yet.
10. **Sheet sizes.** Catalog items have a base unit and conversions, which matches. The plan also wants the area of each sheet size and recipes with part sizes. This can wait for production.

## Stage 2 (database and copy)

- **Official status.** The plan says every record gets its management tags and its official status (posted, documents pending, no documents) from the start. No such field exists yet. It should go in before the cash tables are built.
- **Copy source.** The plan still says the copy reads `storage.json`. The old app now uses PostgreSQL, and the nightly copy reads that database read-only. The plan needs this fix, not the code.
- **Balances match.** Stage 2 is ready when old and new balances match. The import checks compare cash balances and partner debts for reference only. They should become pass/fail once stage 3 has ledgers.
- **Off-server backup.** The plan requires a nightly backup off the server with a tested restore. Backups run, but they stay on the server until the storage bucket is set up.

## Already matching

- PostgreSQL, Drizzle, change history with a screen, nightly copy, and releases from GitHub.
- One login per person, Cyrillic and Latin, colour themes, and hidden card numbers (the copy login can't read them).
- Lists are archived, never deleted, and company details and bank accounts keep their history by date.

## Questions before code changes

1. Should "Phase 0: Foundation" be renamed to stages 1 and 2 throughout?
2. Should stage 1 be finished first (destinations, cost centres, project heads, roles, expense types, charts of accounts), so that you can approve the rules in writing?
3. Should `production_manager` and `purchaser` be kept, or merged into the plan's roles?
