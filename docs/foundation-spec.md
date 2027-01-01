# ENERSI foundation phase spec

Dec 18, 2026 · @Tom

This is the spec for the first phase of the new ENERSI, called “0. Foundation” in the ENERSI rebuild plan. It builds what every later phase stands on: the database, logins and roles, companies and investors, the catalog, change history and the nightly copy of the old app’s data.

Nobody enters money or stock in the new app yet. The team keeps working in the old app, and the new app only reads a fresh copy of its data each night. Draft for your approval: nothing gets built until you say it’s right.

Facts about the old app come from its live data (Dec 5, 2026) and the rebuild plan. Anything marked (inferred) is my reading and needs your check.

## What this phase delivers

- A PostgreSQL database with clean core tables, plus a raw copy of the old data next to them.
- Sign-in, one login per real person, and roles that decide what each person sees in each company.
- Companies, the owner’s own work and investors set up as separate books.
- One partner list, one catalog with fixed units, warehouses and a list of places.
- A change history on every record, with a screen for the owner.
- The nightly copy of the old app’s data, with a morning check report.
- A test copy (staging) and the live app, releases from GitHub, error alerts and nightly backups.

Screens in this phase: sign in, users and roles, companies and investors, partners, catalog, change history and the nightly check report. Reports come in phase 1, cash in phase 2.

## Database basics

- **Two areas in one database.** A “legacy” area holds the old data exactly as copied each night, one table per old data type. A “core” area holds the new, clean tables. Later phases move data from legacy into core one area at a time.
- **Keep the old IDs.** Records that come from the old app keep their old ID, so each night’s copy updates the same rows instead of adding new ones.
- **Every company record belongs to one company.** Cash, stock, debts and documents each carry a company. Shared lists (people, partners, catalog) don’t.
- **Money and quantities are exact.** Amounts are stored as exact decimals in so’m (no rounding errors), quantities to 4 decimal places, so 6.3 tonnes stays 6.3.
- **Dates mean what they say.** A business date (the day money moved or goods arrived) is a plain date. A time stamp (when someone saved) is stored in one standard time and shown in Tashkent time.
- **Nothing is deleted.** Records are archived, not removed. Money and stock tables (built in phases 2 and 3) only add entries, and a mistake is fixed with a reversing entry.
- **The database refuses bad data.** Required fields, links between records and checks (for example, no unit without a conversion) live in the database itself, not only on screens.
- **Changes to the database go through scripts.** Every change to the tables is a numbered script kept in GitHub and run the same way on staging and live.

## Logins, roles and permissions

- **One login per real person.** Logins are created fresh in the new app when each person needs one, not copied from the old app. The old app’s 13 users are copied only so the change history can show who did what.
- **Sign-in.** Email or phone and a password. Anyone who can approve money (owner, accountant) also enters a code from an authenticator app. Logins lock after repeated wrong passwords, and every sign-in is recorded.
- **Roles.** The old app’s 9 roles carry over: owner, accountant, cashier, warehouse, purchaser, production manager, project manager, timekeeper and material accountant. The plan adds foreman and HR, plus a read-only investor role.
- **Role per company.** A person gets a role in each company they work for. A cashier at Metal Flow sees nothing of Enersi unless given a role there too.
- **Permissions by action.** Each role has rights per area: view, create, approve, and change after approval. They’re kept in a table the owner can edit, not written into the code.
- **Two people for big steps.** The permission system has a place for “maker and checker” rules. The amounts are set when cash and purchasing are built (phases 2 and 3).
- **Investors see only their part.** An investor sees the reports of the company they invested in and their own capital account, nothing else.

## Companies, owner’s own work and investors

- **Companies.** Enersi and Metal Flow (stored as “metal-pro” in the old data) start from their names. Legal form, tax ID, address and bank accounts are entered in the app when ready and can change later, with past values kept.
- **The owner’s own work.** “Personal” in the old app becomes its own set of books, built like a company but marked as the owner’s, and kept out of the companies’ profit and the investors’ shares.
- **The group.** All companies sit under one group, so later reports can add them together and remove what they owe each other.
- **Investors.** The owner adds investors and sets each one’s share in each company in the app, at any time. A change of share gets start and end dates, so its history is kept. Capital accounts and profit sharing are built with cash in phase 2.
- **Settings.** A settings table is built now for rules that change over time, such as the price the workshop charges projects (cost, or cost plus a margin, per company, product group or project). That price is first used when production moves (phase 5).

## Partners, catalog, warehouses and places

- **One partner list for the group.** Customers and suppliers (162 in the old app) are kept once, with their tax ID. The import lists likely duplicates for you to check, and merges nothing on its own.
- **Catalog with fixed units.** The 887 items and 94 categories carry over. Each item gets one base unit (for example kg) and fixed conversions (sheet, tonne). Nobody can buy or count in a unit that has no conversion.
- **Unit problems are listed, not guessed.** Items recorded in more than one unit, like the steel sheet bought in tonnes but counted in pieces, go on a “needs your check” list with the evidence.
- **Warehouses.** The 4 warehouses carry over, each under its company.
- **Places.** A list of Uzbekistan’s regions and districts, so each project and site can later record where it is.
- **Projects and accounts as names only.** The 58 projects and 17 cash and bank accounts are copied as names with their company, so reports in phase 1 can group by them. Their money comes later.

## Change history

- **Every change is recorded automatically.** For each new, changed or archived record: who, when, which record and each field’s old and new value. The database writes this itself, so no screen can skip it.
- **Nobody can change the history**, the owner included.
- **A screen for the owner.** Search by record, by person or by date, and see “who changed this amount” in seconds.
- **Old history comes along.** The old app’s 3,650 change records are copied in, read-only, and shown on the same screen.

## Nightly copy of the old app’s data

The old app keeps all its data in one file. Each night the new app copies it and checks it, without changing anything in the old app.

1. **Copy (02:00 Tashkent time).** Take a read-only copy of the old app’s data file. Keep each night’s raw copy for 30 days.
2. **Load.** Put each of the 37 old data types (transactions, purchases, attendance and the rest) into its own legacy table.
3. **Clean.** Fill the core lists (companies, users, partners, catalog, warehouses, projects, accounts) from the legacy tables, keeping old IDs.
4. **Check.** Compare counts for all 37 data types, each cash account’s balance, each supplier’s and customer’s debt, and stock per item per warehouse, against what the old app shows.
5. **Report.** Each morning you get a short report: everything matched, or a list of what didn’t (mixed units, negative stock, duplicate people, records linked to something missing).

The copy runs the same way every night, so running it twice gives the same result. If a night fails, the new app keeps the last good copy and you get an alert.

## Environments, releases and backups

- **Code on GitHub**, in a new private repository apart from the old app. Every change goes through a pull request with checks: type checks, tests and a dry run of database changes.
- **Three places the app runs.** Your computer for building, staging (a test copy loaded with last night’s data) and the live app. Staging and the live app run on Contabo, on the same server as the old app.
- **Releases from GitHub, once a day after work hours**, never from one PC. Database changes run first, and a bad release can be rolled back.
- **Error alerts.** Any error in the live app or a failed nightly copy reaches you within minutes (Telegram or email, your pick).
- **Backups.** A full backup every night and a running log in between, so the database can be put back to any minute of the last 7 days. Backups are kept on a different server: 30 daily and 12 monthly copies. Once a month a backup is restored into staging, to prove it works.
- **Tech.** TypeScript and Next.js, PostgreSQL with Drizzle, Tailwind and shadcn/ui, Uzbek Cyrillic first. Automated tests for every rule, and a short browser test for sign-in on each release.

## Done means

The foundation is finished when all of these are true:

1. You, the owner and the accountant each have your own login, and new logins can be added in the app.
2. Each role sees only the companies and pages it should, proven by an automated test per role.
3. Companies, the owner’s own work and investors can be added and changed in the app, and each change keeps its history.
4. The nightly copy has run 7 nights in a row without an error.
5. Counts match for all 37 old data types, and cash balances and partner debts match the old app to the so’m.
6. Stock per item matches the old app, or the item is on the “needs your check” list with a reason.
7. Every change in the new app shows on the change history screen, and the old history is there too.
8. Staging and the live app both run, a release has gone out from GitHub with all tests passing, and a test error has reached you as an alert.
9. A backup has been restored into staging, and the time it took is written down.

## Not in this phase

- Entering cash, purchases, stock, projects or payroll: those stay in the old app until their phase.
- Reports and dashboards: phase 1.
- The phone app for foremen and storekeepers: later phases.

## Decisions

You settled these on Dec 18.

1. **Where the new app runs: Contabo**, on the same server as the old app. Since Uzbekistan changed its personal data law on March 26, 2026, ordinary personal data such as staff names and salaries may be stored abroad in a country on the government’s list of countries with adequate protection. Germany, the UK, the US, Japan and Singapore are on that list. Only biometric and genetic data must stay on servers in Uzbekistan, so the new app stores none, for example no fingerprints or face scans for attendance. I suggest Contabo’s German region, and checking the law’s other duties, such as reporting a data leak within 24 hours, with your lawyer.
2. **Nightly copy:** a read-only copy of the old app’s data file, taken straight from its server. This needs access to that server once.
3. **First logins:** only you, the owner and the accountant during this phase. Everyone else gets a login when reports go live in phase 1.

Sources: [Kun.uz on the March 2026 change](https://kun.uz/en/news/2026/03/27/uzbekistan-amends-personal-data-law-to-facilitate-global-payment-systems), [Kun.uz on the list of 49 countries](https://kun.uz/en/news/2026/08/04/uzbekistan-approves-49-countries-for-simplified-personal-data-transfers), [Contabo’s locations](https://contabo.com/en/locations).

## Set up in the app

None of these hold up building. Each has a screen in this phase and can change at any time.

- **Company details:** legal form, tax ID, address and bank accounts, entered when ready, with past values kept.
- **Investors and their shares:** added and changed by the owner, each share with start and end dates.
- **Logins:** created fresh for each person when they need one, not merged from the old app’s users.
