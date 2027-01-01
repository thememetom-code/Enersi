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
4. **Rights for the management module, the official module and the reconciliation view.** Added in stage 3 (the `official` and `reconciliation` areas).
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
| Cash ledger (stage 3 branch) | Search by partner, type, project, comment, person or amount. Filters for dates, entry kind, status, official status, company (shared kassa), type, project (including "shared") and cost centre. Sorting by date or amount. A filter only hides rows: each row's balance and the period's opening and closing stay those of the whole account, and a line below sums what is shown (drafts not counted). Approving or cancelling keeps the filtered view. Export to Excel and CSV |
| Balances of projects, the workshop and shared money (stage 3) | Search, filters for kind, company and below, above or not zero. Sorting by name, company, received, paid or balance. Export |
| Loans between projects (stage 3) | Search by side, company or reason. Filters for state (draft, not repaid, overdue, repaid, cancelled), company, between companies or not, and dates. Sorting by date, amount, what is left or due date. Export |
| Bank statement lines (stage 3) | Opens on the lines still needing a person, as before. Filters for status, direction and dates, search by counterparty, tax number, purpose, number or amount, sorting by date or amount. Export with what each line was matched to |
| Reconciliation view (stage 3) | Search, filters for gap, company, source (cash, bank, official), overdue and dates; sorting by date, amount, age or due date. The totals by company and month stay for all gaps. Actions keep the filtered view. Export |
| Opening balances, debts between companies (stage 3) | Short pages with their own form, so an Excel export: openings as three sheets (accounts, projects and workshop, summary per company), a month's debts as two sheets (one row per pair of companies, then every record) |

Left out on purpose: the partner duplicates and catalog unit problems queues (short work lists), and detail pages. No import on the cash pages beyond bank statements: opening balances are one approved entry per account and company, entered by an approver beside the old app's figure, and a file would not make that safer. An amount search ("1 250 000") matches amounts that start with it, so "1000" finds 1,000 and 10,000 but not 100.

Every export is logged in `core.data_exports`; there is no page that shows the log yet.

## Stage 3 (cash), first part — on branch `stage3/cash`, not released

Started on 1 January 2027 at the owner's request, before the two conditions above were met, so it is built and tested but **not in use**. The cash pages say so on screen.

| Plan asks for | Now in the app |
| --- | --- |
| A cash ledger per kassa and bank account, dated by the day money moved | **Касса ва банк** page. Each account has its own ledger with the balance after each entry. Balances are only sums of entries |
| Fixed entry kinds, each with its own link | Customer payment in and supplier payment out need a partner; expense and other income need a type; salary needs who was paid; a transfer needs the other account |
| Every cost has a destination | An expense needs a project or an internal cost centre, and the entry type must allow that place. "Other" types need a comment |
| A transfer is one document that moves both sides | Both sides are entered, approved and cancelled together |
| Drafts, approval, cancelling with a reason and reversal | An entry starts as a draft and counts once approved. An approved entry never changes: cancelling it adds a reversal entry dated today, so closed days stay as they were. The database enforces this too |
| Maker and checker | When an approval rule for cash covers the amount, the person who entered an entry can't approve it |
| Daily count and close | The cashier enters the counted amount; a difference needs a note. A close locks every entry of that account up to that day, in the database too. Reopening needs a reason, newest close first, and is recorded |
| A kassa shared by several companies | Every entry picks one of the kassa's companies, and the page shows each company's share. A company below zero is flagged as having spent another company's cash |
| Balances of projects, the workshop and shared money | One table: opening, received, paid, loans and balance for each project, each workshop and each company's shared money. Cash booked to a project or a workshop is theirs; everything else is the company's shared money. All balances together equal the money in the accounts |
| Stop a project going below zero | Approving a payment that would take a project or the workshop below zero is refused, with the amount short. The money has to come from a loan first |
| Loans between projects | **Лойиҳалараро қарзлар** page. A loan goes between any two of: a project, the workshop, a company's shared money. It has a due date and a reason, starts as a draft, and counts once someone with cash approval in both companies approves it. The lender's balance must cover it. An approved loan is fixed in the database. Repayments are their own records, up to what is left and what the borrower has; the page suggests repaying when the borrower has money, and marks overdue loans. A loan from one company to another is marked as a debt between the companies |
| Opening balances | **Бошланғич қолдиқлар** page. Each account gets one opening per company (a shared kassa once per company), dated on or before its first entry, not for the official books. The old app's balance from the latest nightly copy is shown beside it (matched by account name) and filled in; a person checks and saves it. Projects and the workshop get their opening balance (minus if they owe), moved from the company's shared money, with a summary of what is left there |
| Debts between companies | **Компаниялараро қарзлар** page, by month. Worked out from the records, so nothing has to be kept in step: a payment by one company for another company's project or workshop, a loan from one company's project to another's (the money stays in the lender company's accounts until paid across), and a negative share of a shared kassa, split between the companies with a positive share. Each pair shows what was owed at the start of the month, each record in the month, and what is owed at the end, from the debtor's side. Transfers between accounts no longer change project or shared-money balances; they only move money, so a transfer between companies settles a debt. For every company, its balances minus its money equal what the other companies owe it, and a test checks this on all data |
| Monthly settlement | From the pair's card: a payment from the debtor's account into the creditor's, or, in a shared kassa, moving the spent share to the debtor (no money moves, not for the official books, the debt stays). Both are ordinary transfer drafts, approved like any cash entry; the card lists drafts waiting for approval |
| Bank statement import | **Банк кўчирмаси** page on each bank or card account. Reads the 1C exchange file (1CClientBankExchange, Windows-1251 or UTF-8) and Excel (.xlsx) or CSV statements, finding the columns by their Russian, Uzbek or English headings (one-row or two-row). The account's number is taken from the first statement and later statements must match it. A file can't be loaded twice, and lines from overlapping statements are stored once. Each line is matched to a cash entry of that account with the same amount within 5 days (the same partner first); ties are left for a person. A line from a partner known by tax number becomes a draft customer receipt or supplier payment. The rest are entered from the line (date, amount and direction filled in) or linked to an entry; a line that is not a money event of the account can be ignored with a reason (cash approvers only). Lines nobody recorded, or recorded only as a draft, show in the reconciliation view as Management record missing. Each statement's opening and closing balances are compared with the app's. Cancelling a matched entry sends its line back. Lines and statements never change in the database |
| Official status and the reconciliation view | **Ҳужжатлар назорати** page. It lists every approved record not yet posted, each posted record whose official amount differs, and each official entry with no management record, with totals by company and month. Statuses: documents pending (due date and who brings them), no documents, posted, and not for official books (accountant only, reason required) |
| Official entries as linked records | Posting makes an official entry with its own amount, date, debit and credit account and document, linked to the record. Official-only entries need a reason. An entry with no management record stays listed until one is linked or the accountant marks it official only. Cancelling an official entry puts its records back in the list |
| Rights | Two new areas on the roles page: official accounting, and the reconciliation view, set as in the plan's permissions table |

Still open in stage 3:

1. **Going live needs a decision from the owner.** Each record has one home at a time, so cash can't be entered in both apps. The plan says the old app's cash screens become read-only, but that is a change to the old app, which is not allowed. The other way is that the team simply stops entering cash in the old app on an agreed day.
2. **Project balances from the old app.** The opening page takes project balances by hand. The old app's per-project figures are not in the nightly copy's checks yet, so they can't be shown beside the form.
3. **Loans from the old app.** Loans between projects recorded in the old app are not copied in; open ones would be entered as openings or new loans on the switch day.
4. **The old app's payments between companies** (86 payments, 138 mn so'm) are not copied in. Whatever is still owed on the switch day has to be entered, for example as a payment between the companies dated on the opening day. A month's balance confirmed by both companies' heads is not built either.
5. **Receipts matched to customer bills and payments from the payment queue.** These need bills and purchases, which come in stages 4 and 5.
6. **Bank statements: tested only on sample files.** The readers were written from the 1C format and common Uzbek and Russian headings, not from a real statement of the companies' banks. Old Excel (.xls) files must be saved as .xlsx first. Bank lines do not become official entries yet: that needs the charts of accounts.
7. **The monthly bridge** from management profit to official profit. It needs the charts of accounts and the official profit and loss.
8. **Telegram alerts** for records still pending after the agreed number of days, which the accountant has to set.
9. **Editing a draft.** Today a draft is cancelled and entered again.
10. **Warning before a kassa goes below zero.** It is left out until opening balances are in, or every payment would be refused.

## Stage 2 (database and copy)

- **Official status** is on each cash entry (stage 3 above).
- **Copy source:** the plan still says the copy reads `storage.json`. The old app now uses PostgreSQL, and the nightly copy reads that database read-only. **The plan needs this fix, not the code.**
- **Balances match:** the import compares cash balances and partner debts for reference only. They become pass/fail once stage 3 has ledgers.
- **Off-server backup:** backups run, but they stay on the server until the storage bucket is set up.

## Already matching

- PostgreSQL, Drizzle, change history with a screen, nightly copy, and releases from GitHub.
- One login per person, Cyrillic and Latin, colour themes, and hidden card numbers.
- Lists are archived, never deleted.
- Company details and bank accounts keep their history by date.
