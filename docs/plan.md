# ENERSI rebuild plan

Dec 31, 2026 · @Tom

A rebuild is worth it, because the slowness, lost edits, cash gaps and locked stock all come from one root cause: the whole company’s data lives in one JSON file that every page downloads and rewrites. Fixing pages one by one won’t remove that.

The plan: build the new ENERSI as one app with two modules, production and installation, beside the old one on a real database. Copy the old data into it every night and switch one area at a time (rules and lists, cash, purchasing and stock, projects and installation, production, payroll), so the team never stops working. Every so’m, material and working day is booked to a destination (a project, a work order or a cost centre), and projects get balances instead of their own cash boxes.

This version follows the owner’s document “ENERSI ERP: asosiy qarorlar va yo’l haritasi” (Dec 29, 2026). Where it and the earlier plan differed, the owner’s document wins, and the section says so. Facts come from the live app’s data on Dec 5, the owner’s review of the Dec 29 backup, and about 100 coding sessions on ENERSI since August. Anything marked *(inferred)* is my reading and needs your check.

## The business and the app today

In your words (Dec 18): the company produces and installs electrical systems. It can have several investors and several legal entities, runs many projects in different places across Uzbekistan, and has its own production, whose products go into its projects and are also sold.

The old app matches this, with three “organisations”: **Enersi**, **Metal Flow** and **Personal**, which is the owner’s own work (you confirmed, Dec 18). Projects are named by place (Toshkent, Ohangaron, Chirchiq, Yangiyo’l, Kogon, Amirsoy and others). Most of the project names I saw are the owner’s own work, not a company’s. The workshop at Ko’k Terak runs as a project under Metal Flow, so its costs are booked like a customer job. Cash accounts are marked as a company’s own, shared, or founder accounts. A screen for funding between companies exists but has never been used. Around 100 employees work in brigades and are paid by salary, hours and piecework.

**Main flows as the app runs them now:**

1. **Projects (Лойиҳалар):** each job is a production or installation project with a contract value, estimate, materials, finance tab and five statuses from Draft to Closed. Small walk-in jobs use a “quick project” added in September.
2. **Purchases (Харидлар):** entering a purchase adds the goods to stock at once and creates a supplier debt. Payment happens later from Kassa or from the Purchases page.
3. **Warehouse (Омбор):** 4 warehouses and 887 catalog items. Materials are issued to projects or used by production batches by their bill of materials (BOM).
4. **Production and delivery:** a batch checks stock against the BOM, deducts materials and books the cost; finished goods are handed over with a document number, which books income.
5. **Installation acts:** completed work is accepted as a % of the contract and booked as income.
6. **Cash (Касса, Молия):** 17 cash and bank accounts, receipts, payments, internal transfers and founder (Таъсисчи) money. Payments to staff and suppliers go through payout requests that the owner approves.
7. **People:** attendance by brigade, payroll periods, piecework, payroll payments.
8. **Roles:** owner, manager, accountant, warehouse, HR and cashier, each scoped to organisations.

**How much each area is used** (records in the live app on Dec 5, 2026):

| Area | Records | What it tells us |
| --- | --- | --- |
| Attendance days | 6,887 | Daily, heavy use |
| Cash transactions | 2,821 | Daily, heavy use |
| Change history (audit) | 3,650 | Kept, but no screen shows it |
| Purchases | 314 | Weekly use |
| Payroll payments | 313 | Monthly use |
| Card receipts | 308 | Regular use |
| Piecework accruals | 201 | Monthly use |
| Contracts | 178 | Regular use |
| Partners (customers, suppliers) | 162 | Regular use |
| Projects | 58 | Regular use |
| Production batches | 3 | Hardly used |
| Deliveries | 2 | Hardly used |
| Installation acts | 2 | Hardly used |

The app is used every day for cash, attendance and purchasing, but production, deliveries and installation acts are almost unused, because that work is tracked in Excel (you confirmed, Dec 18).

### What the Dec 29 backup shows

The owner’s review of the Dec 29 backup, cancelled records left out: working days are booked to projects well, but material use is barely tracked.

| Area | What the data shows | What it means |
| --- | --- | --- |
| Attendance | All 6,685 working days name a project | A strong base |
| Expense payments | 99% of 1,249 have a project, but only 72% by amount | The big ones without a project are mostly uncategorised, financial help and tax |
| Purchases with a project | 1 of 54 in September, 63 of 67 in November, 32 of 32 in December | Much better now |
| Issues from stock | Purchases total 2.56 bn so’m, but only 27 issues worth 15.1 mn so’m are recorded | The biggest gap |
| Ko’k Terak workshop | One “project” holding 36% of working days and 24 sales contracts | No cost per order can be seen |
| Payments between companies | In 86 payments one company paid for the other, 138 mn so’m in total | These must be counted as debts |

Contract values on projects are sometimes wrong too. Kogon solar panels shows 1 so’m against a 2.00 bn contract, and Zomin Sifat (MF) shows 50 bn against 5.02 bn of contracts. The backup also shows 9 of 16 active projects with no head, 338 supplier payments with no project, and cash closed only up to Dec 14.

## Problems seen so far

Most problems trace back to how data is stored, not to any one page. The app keeps all records in one file, `storage.json` (1.7 MB in August and growing), and every page downloads the whole file from `/api/storage`, then saves it back.

| Problem | What we saw | What it costs |
| --- | --- | --- |
| Whole database in one file | Every page loads all 6,887 attendance days, 2,821 transactions and more, even to show one list | Pages get slower as data grows; two people saving at once can overwrite each other |
| Stock is a number, not a history | “Opening quantity” is overwritten as current stock; history is worked out backwards | On Dec 5 one wrong figure (6,300 tonnes for 6.3) locked every purchase of a steel sheet, and no screen could fix it |
| Mixed units | One material counted in pieces, bought in kg, entered in tonnes | Wrong stock, wrong cost, locked records |
| Purchase equals receipt | Entering a purchase adds stock at once; no request, approval or goods check | Stock rises before goods arrive; two separate ways to pay a supplier |
| Cash dated by entry, no daily close | A 1,900,000 so’m expense for Dec 4 was entered on Dec 3; nobody counts and closes the kassa each day | Gaps between cash in the drawer and the app that take hours to explain |
| History hidden, edits overwrite | 3,650 change records are stored, but no screen shows them; “Entered by” shows only the creator | Nobody can see who changed an amount, date or account |
| Unclear users | Two users with the same name (owner and cashier) | Can’t tell who entered a payment |
| Money must hang on a project | Small jobs needed a quick-project workaround | Extra steps for everyday sales |
| Built one request at a time | About 100 coding sessions since August, each adding one feature; on Aug 22 and 23 the app was redeployed every 15 to 40 minutes | Pages behave differently; users get errors when a deploy lands mid-task; no automated tests guard money and stock rules |
| One person holds it all | You are the only developer and admin; deploys run from one Windows PC | Any fix depends on you, and on that PC |

The server itself is fine: in August it answered in about 5 ms and was nearly idle. The slowness most likely comes from the app’s design, so a bigger server would not fix it (inferred).

You also said the app looks dated and inconsistent. I haven’t seen the screens yet, so the design part of the plan rests on your words *(inferred)*.

## Lessons from the old app

Your own list of what went wrong (Dec 18), and how the new app avoids each one. More points to come.

| What went wrong | How the new app avoids it |
| --- | --- |
| **1. Production and installation were joined** in one project type | Two separate modules. **Production** works in the workshop: work orders, materials issued, finished goods into stock. **Installation** works on customer sites: estimate, crews, monthly acts. They meet in one place only: a waybill moves finished goods from the workshop to a site or customer. A project can use one or both. |
| **2. The wrong stack** | The biggest mistake was the storage: the whole database in one JSON file that every page rewrites. The new app uses PostgreSQL with ledgers. Business rules (prices, stock, cash) live in their own layer with tests, not inside screens, so screens can change later without touching the rules. I suggest keeping TypeScript, because a new language would slow the rebuild; if something about Next.js itself bothered you, that is open to change. |
| **3. Built along the way, without a plan** | This document comes first. Each phase starts with a short spec (screens, documents, statuses, who approves, which checks prove it works) that you approve before any code. New ideas go on a list and wait for their phase. |
| **4. Hardly any tools** | From day one: GitHub with one task per change, automated tests on money and stock rules, a staging copy for trying things, error alerts, database migrations, nightly backups and releases from GitHub, not one PC. |
| **5. The wrong business approach** | Records were edited in place and money hung on projects. The new app works with documents that move through statuses (request, approve, receive, pay), ledgers that only add entries, approvals and closed periods. See the five rules in the next section. |
| **6. More to come** |  |

### One app, two modules

The owner decided on one app and one database, with production and installation as separate modules (Dec 29), because people, money and stock are shared. 32 of the 78 staff who worked on projects worked in more than one area.

- Shared core: staff and attendance, cash, purchasing, stock, customers and contracts.
- Production: customer orders, recipes (BOM), materials issued, finished goods, panel passport.
- Installation: estimates, brigades, goods delivered to sites, acts of completed work.
- The owner’s own work: a separate organisation inside the installation module, seen only by people with access.
- Modules are not tied to a company. Metal Flow also does installation, so both companies use both modules.

Two separate apps would only pay off if owners, money and staff were fully separate. Keeping today’s single “project” type for everything mixes the workshop’s and the sites’ rules, so no cost per product comes out.

## How each flow should work in the new app

Five rules shape every flow, and they fix most of the problems above:

- **Every movement is a record, never an overwrite.** Money and stock change only through dated entries. A mistake is fixed with a reversing entry, so the history always adds up.
- **Documents have statuses.** Draft, approved, done, cancelled. Each step says who may move it on.
- **Money and goods are separate steps.** Ordering, receiving, invoicing and paying are four events, not one.
- **Every change is visible.** Who changed what, when, from which value to which, on every record, on screen for the owner.
- **Periods close.** A closed day (cash) or month (stock, payroll) can’t be changed without a recorded reopening.

### Every cost has a destination

No cost can be saved without one of three destinations (the owner’s rule, Dec 29):

- Installation project (a site), for example Zomin Sifat.
- Production work order: a specific product or panel batch with its own number. Product cost comes from the work order.
- Internal cost centre: workshop, office, transport or management.

When each resource becomes a cost:

| Resource | Becomes a cost | Document | Entered by |
| --- | --- | --- | --- |
| Labour (salary, hourly) | On the day worked, not the day paid | Attendance: person, day, destination | Timekeeper or brigade leader |
| Piecework | When the work is accepted | Piecework sheet with the work order number | Head of production |
| Material from stock | When issued, not when bought | Issue document | Storekeeper |
| Goods bought straight for a site | When received | Receipt and issue together | Buyer, approved by the site head |
| Services, transport, meals | When the service is done | Expense document | Cashier or accountant |
| Panel made in the workshop for a site | With the waybill | Waybill (накладная) at cost plus markup | Storekeeper |

A payment is not a cost: it only clears a debt. Mixing the two counts a cost twice or loses it. So every cash payment picks three things: which project balance it comes from, which company it is paid in the name of, and what it is for (cost, debt payment, advance or loan). With those three, every report in this plan builds itself.

### Editing, cancelling and deleting

The old app added edit and delete one screen at a time, and it was hard every time (you said, Dec 29). In the new app these rules are built once and every screen uses them.

- **Drafts:** whoever made a draft can edit or delete it freely, because it has not touched money or stock yet.
- **Approved or done documents:** never deleted. They are cancelled with a reason, the app reverses their money and stock entries, and a corrected copy can be made in one tap.
- **Small fixes on approved records:** fields that don’t move money or stock (a comment, a contact, a description) stay editable, with the old value kept in the change history.
- **Lists (partners, products, units, expense types):** editable at any time, with history. Once a record is used, it can only be archived, not deleted.
- **Closed days and months:** nothing in them can be edited or cancelled until someone with the right role reopens the period, and the reopening is recorded.
- **Who can:** each role has its own rights to edit, cancel and reopen, per company. Cancelling a big or unusual document needs a second person.

### Sales and projects

1. A customer request becomes a **quote**, then a signed **contract** (outgoing).
2. A contract opens a **project** (production or installation), or a **simple sale** for small jobs, with no project needed.
3. The project holds the estimate, planned cost and planned profit.
4. The customer is billed by **stage**: delivered goods, signed installation act or agreed advance.
5. Payments are matched to those bills, so what the customer owes is always exact.
6. The project closes when everything is delivered, accepted and paid.

### Purchasing

Every request for materials, goods or services, in the workshop and on sites, starts from one document: the request (талабнома). “Order” stays the word for a customer’s order. Working hours and small cash expenses need no request. This follows the owner’s document and replaces the earlier purchase steps.

The chain is request, supplier offers, approval, contract annex, receipt, issue. Goods already in stock are issued without offers or a contract. The split across destinations travels down the chain and is never entered twice.

1. Who enters: for now the materials accountant enters requests and fills in “requested by”. Someone other than the person who entered it approves. Entry through Telegram didn’t work well, so later others enter requests in the app or through a separate link with a login.
2. One line, several destinations: each line has the item and total quantity, with its split underneath. For example, 30 m² of metal sheet: 10 m² to project A at ENERSI and 20 m² to work order B at Metal Flow. The split must add up to the line, and a request with no destination can’t be sent.
3. Offers: the request is built from suppliers’ offers. Each line carries supplier, price, VAT and amount, with the offer file attached.
4. Contract annex: when a contract is made, the approved lines are picked and the annex (specification) fills itself. There is one annex per company and supplier, with the same items merged. The project doesn’t show on the annex but stays linked in the app. If a contract with that supplier exists, the annex is added to it. A line used in a contract is marked and can’t be used again. A change of price or quantity changes the request and sends it for approval again.
5. Receipt and issue: if fewer goods arrive, the storekeeper decides who gets how much, and the rest stays open. Extra goods stay in stock and aren’t booked to the project. If one company buys for both, the issue records a debt between the companies.

### Approvals in Telegram

- When a request opens, a Telegram bot messages the project head and the company head at once: what, how much, at what price, from whom, for which project, who asked and by when.
- The first decision counts. The other head sees who approved or rejected, and the company head can still stop it until the purchase is made.
- If the person asking is the project head, the company head should approve. The company head’s own requests are written by the accountant and go to the company head.
- In a request with several destinations, each project head approves only their share, and each company head their company’s shares.
- After approval, both heads can follow the request’s status.
- The bot takes approvals only from a Telegram account linked to a user in the app.
- Every active project and work order must have a head. In the Dec 29 backup, 9 of 16 active projects have none.

### Warehouse

- Each item has one base unit (for example kg) and fixed conversions (sheet, tonne), checked when entered. Today “шт” and “дона”, “м” and “метр” run as separate units.
- Stock is a ledger of movements per warehouse: receipt, issue to project or production, transfer, write-off, count adjustment.
- Stock is calculated from documents; nobody changes a balance by hand.
- Stock can’t go below zero; an issue without stock is blocked with a clear message.
- Cost is the average per warehouse, recalculated on each receipt.
- Material becomes a cost when it is issued, in the real quantity, with returns subtracted. Stock bought for the warehouse is not a cost until issued.
- When material from shared stock goes to a project, its value moves from the project’s balance to the company’s shared balance.
- A stock count (monthly or as needed) records differences as adjustments, with a reason.

### Production and delivery

Product cost comes from the work order (the owner’s design, Dec 29). The customer order, the work order and the workshop are kept apart: the order holds customer, contract, price and payment; materials and hours go on the work order; the workshop keeps only its shared costs.

1. An order opens: customer, contract, price.
2. One or more work orders open from it. A small order is one work order.
3. Each work order gets its materials, hours and services, plus the workshop’s shared share at month end.
4. That gives the work order’s cost and, divided by quantity, the cost of one piece.
5. The order’s cost is the sum of its work orders.

| Record | Answers | Gets hours? |
| --- | --- | --- |
| Contract | Who bought what, for how much | No |
| Recipe (BOM) | What one piece is made of and how long it takes | No |
| Work order | What the workshop is making now, and how many | Yes, and materials |

A work order links to its contract and its recipe. Finished goods go into finished-goods stock with their real cost, and leave with a waybill (накладная).

#### Hours in the workshop

- The timekeeper records who came and how many hours, as now. For now the timekeeper stays in the workshop and notes who worked on which work order. Yesterday’s work order is preselected, so one job is one tap.
- Several jobs in a day split the hours in half-hour steps. Cleaning, waiting and work not tied to an order go to “workshop general”.
- The split hours must equal the attendance hours; anything left goes to “workshop general”. Its share is checked weekly: above about 20%, hours are probably being logged wrong.
- Example (illustrative): salary 4.5 mn so’m and 225 planned hours a month make 20,000 so’m an hour. A 9-hour day puts 4 hours on a cabinet (80,000), 3 on a panel (60,000) and 2 on workshop general (40,000).
- Small orders share one “small orders” group, split at month end by standard hours. Series work also records pieces finished each day, so hours per piece show.
- Until then, the old app’s attendance only picks a project, so the order’s project stands in for the work order.

#### Plan against actual

The BOM is the plan; the costs booked to the work order are the fact. The storekeeper records real quantities issued. The old app deducts materials by recipe, which hides the difference, so in the new app the BOM is used only for comparison.

| Cost | How it reaches the work order |
| --- | --- |
| Material issued from stock | When issued, in the real quantity; returns subtracted |
| Bought specially for this order | When received and issued to the work order |
| Bought for stock | Not until issued |
| Cash paid for a service on this job (painting, hauling) | Directly |
| Payment of a supplier debt | Never; the material is already counted |
| Rent, power, shared meals | To workshop general, split later |

Example (illustrative): the BOM needs 2,000 kg of sheet. 2,150 kg is issued and 50 kg returned, so real use is 2,100 kg. The 100 kg gap is checked: scrap, a wrong BOM or unrecorded use.

Workshop shared costs (rent, utilities, the master’s pay) are split to work orders once a month by hours logged.

#### Panels to sites

A panel goes from the workshop to a site with a waybill, at cost plus markup. Example (illustrative): 6 mn so’m materials, 1 mn labour and 0.5 mn workshop share make a 7.5 mn cost. At a 10% markup the installation project is charged 8.25 mn, and 0.75 mn is workshop profit. The markup is internal profit and is removed in the company-wide report, so it isn’t counted twice. The markup percentage is still open.

### Sheet metal and cutting

Sheets are cut on a laser or CNC machine, which makes its own cutting plan (you confirmed, Dec 18). ENERSI tracks the metal around it.

1. Stock is kept in **whole sheets**, and each sheet size knows its area (for example, 1.25 × 2.5 m = 3.125 m²).
2. A box’s recipe lists its **parts with sizes** (front, back, sides, door), not just square metres.
3. **Before cutting**, the app estimates sheets for a work order from the parts’ area plus a waste rate, which is good enough for quotes and buying metal.
4. **After cutting**, the operator enters sheets used and offcuts kept, or the app imports the machine’s cutting report if the machine can export one. The machine’s software is not known yet.
5. Usable **offcuts** go back to stock with their size and are used first; only real scrap is written off.
6. Planned and issued sheets are compared per work order, so overuse shows up.
7. The real waste per box type updates the estimate, so quotes get more accurate over time.

### Installation

On site, the destination is the project plus its estimate line. Hours, materials and services are booked to that line. The owner’s daily brigade report replaces the earlier monthly foreman entry.

- First the estimate goes in; 10 to 20 large lines are enough. The test project is Zomin Sifat, whose estimate section is empty today.
- There is one report per brigade per day. The brigade leader or the timekeeper can enter it; the other sees it and corrects it if needed, and who entered and changed it shows. Suggested: the brigade leader writes it that day and the timekeeper checks it next morning.
- The report says who worked and how many hours, on which estimate line, and the volume done. Without volume, output can’t be seen.
- Example (illustrative): 120 m of cable pulled at 10,000 so’m of labour per metre in the estimate is 1.2 mn. Four workers at 250,000 each cost 1.0 mn, so the difference is +200,000.
- The same report gives percent done and the act of completed work, piecework pay (volume × rate), materials issued against plan and new material requests, work outside the estimate (grounds for extra payment from the customer), reasons for stoppages and rework, and which estimate line a subcontractor was paid for.
- Meals, fuel and travel aren’t split to lines; they go to the project.
- The signed act bills the customer; materials used on site are issued from stock to the project.

### Cash and bank

1. Each kassa and bank account has its own **cash ledger**, dated by the day money actually moved.
2. Receipts are matched to customer bills; payments come only from the approved **payment queue** (suppliers, salaries, expenses).
3. A transfer between accounts is one document that moves both sides at once.
4. At the end of each day the cashier **counts and closes** the kassa; any difference is recorded, not hidden.
5. A kassa can be **shared by several companies**, chosen in the kassa’s settings (for example, Asosiy kassa for Enersi and Metal Flow). Every entry picks one of those companies, and the kassa shows each company’s share of its balance. When a company’s share goes below zero, it has spent another company’s cash; the app records that as a debt between the two companies, settled monthly. The daily count still covers the whole drawer (you decided, Dec 18).
6. Every cash entry has a **fixed kind** built into the app: customer payment in, supplier payment out, expense, salary, transfer, founder money in or out, and other income. Each kind needs its own link: a customer bill, a supplier debt, the payroll list or the other account.
7. Purchases and sales are not cash entries. They are documents in Purchases and Sales that create debts; the kassa only pays or receives them.
8. Expense and other income entries need a **type** from a short list that the owner or accountant keeps in settings. Each type says where the cost goes: a project, the workshop or company overhead. “Other” needs a comment, and old types are archived, never deleted (you decided, Dec 18).
9. Founder money in and out is kept apart from company income and expenses.
10. Bank statements can be imported and matched.

Projects get balances, not cash boxes (the owner’s decision, Dec 29). Where money sits (kassa, card, bank) and which project it belongs to are recorded separately. With 16 projects in progress, a kassa each would split every fuel or meal payment across boxes, multiply transfers and make a daily count impossible. A separate kassa is needed only when:

- Another person physically holds the money. An accountable advance, like today’s “Аванс” accounts, is the right way.
- The money belongs to another owner. The owner’s personal work is such a case, and many of its payments go through Asosiy kassa today, so the owner recommends a separate kassa for it.
- An investor or legal entity requires it, for example a separate bank account.

The owner also asks for the tax and accounting side of personal work and money between companies to be checked with an accountant or lawyer.

Starter expense types, to change in settings:

| Expense type | In the app | Where the cost goes |
| --- | --- | --- |
| Fuel | Ёқилғи | Project or workshop |
| Transport and freight | Транспорт ва юк ташиш | Project or workshop |
| Meals for workers | Тушлик | Project |
| Small purchases, not for stock | Майда харид | Project, workshop or overhead |
| Business trips | Хизмат сафари | Project or overhead |
| Tool and equipment repair | Асбоб-ускуна таъмири | Workshop or overhead |
| Rent | Ижара | Overhead |
| Utilities | Коммунал хизматлар | Workshop or overhead |
| Phone and internet | Алоқа ва интернет | Overhead |
| Office and household | Офис ва хўжалик | Overhead |
| Bank fees | Банк хизмати | Overhead |
| Taxes and duties | Солиқ ва йиғимлар | Overhead |

Other income starts with three types: scrap sales, rental income and bank interest.

### Project balances and loans between projects

Each project’s report shows its contract, money received from the customer, costs, balance, loans given and taken, and profit. All balances together equal the money in cash, cards and bank.

When a balance runs short, the app asks where the money comes from (another project or the company’s shared funds), and a head approves. The money doesn’t move physically; the loan is its own record.

| Step, mn so’m (illustrative) | A balance | B balance | B owes A |
| --- | --- | --- | --- |
| Start | 250 | −30 | not recorded |
| A lends B 30 | 220 | 0 | 30 |
| B’s customer pays 100 | 220 | 100 | 30 |
| B repays the loan | 250 | 70 | 0 |

- A project can’t lend more than its balance.
- When money reaches B, the app suggests repaying.
- A loan is never deleted; repaying it is a new record.
- When an ENERSI project lends to a Metal Flow project, a debt between the companies is recorded too.
- Every payment picks a project or “shared”. In the Dec 29 backup, 338 supplier payments have no project.
- The workshop has its own balance like a project, and money from customer orders goes there. Loans between projects and the workshop need a head’s approval, an amount and a due date. If the workshop is Metal Flow’s and the project ENERSI’s, a debt between the companies is recorded too.

Not every transfer is a loan:

| Case | Recorded as | Money comes back? |
| --- | --- | --- |
| The workshop is short of cash for metal, project A lends | Loan | Yes |
| Project A is short, the workshop lends | Loan | Yes |
| Project A takes a panel from the workshop (waybill) | Internal sale at cost plus markup | No |
| Project A pays the workshop in advance for a panel | Advance, closed when the panel is delivered | No, the panel closes it |

The loans report (illustrative):

| Lender | Borrower | Lent | Repaid | Left |
| --- | --- | --- | --- | --- |
| Project A | Project B | 30 | 10 | 20 |
| Company shared | Project B | 50 | 0 | 50 |

### Money rules for projects

The main rule: a cost is booked to the project on the day the work happens, and the payment leaves the project’s balance and clears the debt. These cases keep that rule intact.

| Case | Rule | Why |
| --- | --- | --- |
| Salary | A cost to the project by attendance; when paid from cash, it leaves that project’s balance | Salary isn’t counted twice |
| One person on several projects in a month | Salary split by share of hours; the payment leaves each balance in the same shares | 32 of 78 staff worked in more than one area |
| Advance to an employee | The employee’s debt, deducted from salary; not a cost | The month of the advance keeps a true profit |
| Taxes on salary | To the same project; VAT, profit tax and the like go to “company shared” | Part of today’s big payments with no project is tax |
| Money to an accountable person (brigade leader, buyer) | Leaves the balance when given; becomes a cost when the receipt or report comes in; a warning when overdue | Money in someone’s hands doesn’t get lost |
| Customer advance | Goes into the balance; revenue is counted when the act is signed | A project with an advance doesn’t look profitable too early |
| Amount the customer holds back (if any) | A separate receivable with its return date | The gap between contract and money received is clear |
| Office and management costs | Split once a month across active projects, by working days or revenue | Otherwise project profit looks higher than it is |
| Workshop markup | Internal profit, removed in the company-wide report | One profit isn’t counted twice |
| Project balance going below zero | The app stops the payment and asks for the loan source; a head approves | No hidden loans |
| Loan due dates | Every loan has a repayment date; overdue loans show in the weekly report | Loans aren’t forgotten |
| Closing a project | Loans at 0, accountable money cleared, leftover material back in stock; final profit recorded and the project locked | No costs land on a closed project |

### People and payroll

- Timekeepers or brigade leaders mark attendance by brigade each day, from a phone. Each day names its destination: a project, a work order or a cost centre.
- In the workshop, hours are split by work order in half-hour steps (see Production and delivery).
- Salary is a project cost on the day worked, not on the day it is paid.
- At month end the system calculates salary, hours, piecework and Sunday pay for the period.
- HR checks and closes the period; payouts go to the payment queue.
- Advances are the employee’s debt and are deducted from salary, not booked as a cost. Deductions are recorded against the period, so what each person is owed is always exact.

### Companies, investors and profit

1. Each **legal entity** has its own books: cash and bank accounts, stock, debts, tax ID and documents. Every record belongs to exactly one entity.
2. The **group view** adds the entities together for the owner and investors, and removes what they owe each other, so nothing is counted twice.
3. When one entity works for, sells to or lends to another, that is a **document between them** (an internal sale, a service or a loan), so both sets of books stay right.
4. Each **investor** has a capital account in the company they invested in: money put in, money taken out, and their share of that company’s **whole profit**, not of single projects (you confirmed, Dec 18).
5. **Profit is shared** only after a period is closed, using each investor’s agreed share, and paid out through the payment queue.
6. Founder money already kept apart in the old app moves into these investor accounts.

The owner’s own work (“Personal” today) is a separate organisation inside the installation module, seen only by people with access, with its own kassa (the owner’s document, Dec 29). When it uses a company’s workers, materials or cash, that use is recorded as a charge to the owner, so each company’s profit and each investor’s share stay correct. How that charge is worked out is still an open question.

### Places and projects

1. Each project has a **region, district and site address**, a responsible manager and the entity that signed the contract.
2. A site can hold its own **site stock**: materials issued to a project stay on that project’s books until used or returned.
3. Reports group profit, debts and work in progress by entity, region and manager.

### Product sales

- Products from the workshop sit in finished-goods stock with their real cost.
- They leave in one of two ways: a sale to an outside customer (with its own price list and invoice), or a waybill to a project.
- A panel goes to a project at cost plus markup (the owner’s decision, Dec 29; the percentage is still open). This replaces the earlier choice between at cost and cost plus margin. If the workshop and the project belong to different companies, or the project is the owner’s own work, it is an internal sale and a debt between them is recorded too.
- The workshop is a production unit and a cost centre, not a customer job: its costs go into the work orders, so each product has a true cost and margin. It also has its own balance, where money from customer orders comes in.

### Roles and permissions

- One login per real person; no shared or duplicate names.
- Roles (owner, manager, accountant, materials accountant, warehouse, cashier, timekeeper, brigade leader, foreman, workshop head, HR) decide what each person can see and do, per company.
- The workshop head sees production screens only, mostly on a phone: opens work orders, asks the warehouse for materials and marks finished goods done (you asked, Dec 18).
- The brigade leader sees only their own brigade, enters its daily report and sees no money amounts (the owner’s document, Dec 29).
- Every active project and work order has a head, who approves its requests.
- Staff and company card numbers are hidden in the new app.
- Big or unusual actions need a second person: maker and checker.

### Look and language

1. Each person picks a **color theme** in their settings: navy blue (the default), green energy, graphite and orange, or white and violet. All colors live in one place in the code, so a theme is a small set of values. Status colors (green, amber, red) stay the same in every theme.
2. Each person picks **Cyrillic or Latin** in their settings. Every screen text is stored once and shown in either script, built in from the first screen, not added later. Names and notes people type stay as they were typed.

Both switches were your choice (Dec 18).

## Management and official accounting

ENERSI has two accounting modules over one record of what really happened. The management module shows the owners every real payment, cost, balance, obligation and project result. The official module holds the documented side: postings by Uzbek standards, VAT, official payroll, reports and the exchange with 1C. Every real transaction is entered once in management, which is the main record; the official side holds its own entries linked to it, and each management record carries an official status, so a missing document or a difference between the two modules stays visible to the owner and the accountant until it is settled. Nothing is hidden or deleted; corrections are made by reversal. Database and build details come after this design is agreed.

### How the two modules fit together

*Diagram: Every real event starts in management; gaps stay in view (two accounting modules · one record per real event)*

not yet documented\
documented\
Real events · Bank and cash payments, purchases, sales and acts, work orders, brigade reports, pay\
Management module · One record for every real event, with project, cost destination and person · Real cash and bank balances, obligations, project profit, cash forecast\
Reconciliation view · Each unposted record: amount, age, owner · Owner and accountant see it; nothing hidden · Posted as soon as its document arrives\
Official module · Documented records on NAS 21 accounts · VAT books, official payroll, reports · The accountant posts and closes months\
Outside systems · 1C, Didox, my.soliq.uz, my.mehnat.uz

Each real event is entered once in management. Documented records go on to the official module and then to 1C and the portals; the rest wait in the reconciliation view until their documents arrive.

### The management module

The management module is the owners’ picture of where the money really goes: every cash box, bank account and person holding company money, every obligation, and the profit of each project and work order. It covers all three companies (Enersi, Metal Flow, Personal) and shows them apart or together.

| Area | What the owners see | Where it comes from |
| --- | --- | --- |
| Money | Balance of every bank account, cash box and person holding an advance, today and day by day; the daily cash count against what the app expects | Cash and bank entries, daily close |
| Obligations | What the company owes each supplier, subcontractor, worker and installer, and what each customer owes; how old each debt is; loans between projects and between companies | Receipts, acts, pay, payments, loans |
| Projects | Contract value, acts signed, money received, costs by destination, profit to date and forecast to finish, estimate against actual | Contracts, acts, every cost tagged with a project |
| Production | Cost of each work order and panel: materials, hours and the workshop share | Work orders, material issues, hours |
| Installation | Brigade days, piecework earned, materials on site, cost per site | Daily brigade reports, issues to sites |
| People | Pay earned, piecework, advances, what is paid and what is still owed, by person and by project | Pay rules, brigade reports, payments |
| Cash forecast | Money expected in and out over the coming weeks, by company and project | Contract payment dates, approved requests, pay days |
| Documents | The official status of each record, so the owners also see what the company still lacks documents for | Official status (below) |

Built for daily use:

- **Quick entry on a phone:** a payment takes amount, cash box or account, who was paid, project, destination and a photo of the receipt.
- **Approvals in Telegram:** requests and payments above the owner’s limits go for approval, as the owner’s rules set out.
- **One question per screen:** “How much cash do we hold?”, “Who do we owe?”, “Is this project making money?”, each with a drill-down to the single record.
- **Same record, no re-entry:** the accountant works from the records the team has already entered, and never retypes them.

### Official status and the reconciliation view

#### Which record is the main one

The management record is the main record. It is made when the real event happens (money moves, goods arrive, an act is signed) and says what really happened. Official entries are separate records made from it by the accountant, each linked to the management record or records behind it, with their own amount, date and accounts. Posting never changes the management record, and a change to a management record after posting shows in the reconciliation view for the accountant to follow up.

The links can be one to one, one to many or many to one: one cash payment can be covered by several invoices, and one invoice can cover several payments.

#### Records on one side only

- **Official only:** the accountant’s entries with no payment or real event behind them (depreciation, tax accruals, exchange differences, VAT adjustments). Here the official entry is the main record. They show in management reports as their own line, so the monthly bridge still adds up.
- **Management record missing:** a real event that reaches the official side first, such as a bank statement line nobody entered, an incoming e-invoice from Didox with no purchase behind it, or an official payroll line for someone with no management pay. The app never treats these as official only. Bank statements and incoming e-invoices are checked against management records when they arrive, and anything unmatched becomes a draft management record for the person responsible to complete. The official entry stays in the reconciliation view as Management record missing until a management record is linked, or until the accountant marks it official only with a reason.
- **Management only:** records that never belong in the official books, such as moving cash between the company’s own cash boxes, internal cost splits between projects, and plans and budgets. The accountant marks them Not for official books with a reason, and they stay visible in the monthly bridge.

#### Official status

Every management record carries one official status, and the reconciliation view lists every record that isn’t posted or marked Not for official books.

| Status | Meaning | Who moves it on |
| --- | --- | --- |
| Posted | The documents are complete and linked official entries are in the official books | The accountant |
| Documents pending | A document is expected (e-invoice, act, advance report, contract) and has a due date | The person named on the record |
| No documents | A real payment with no document arranged yet | The accountant decides how it is settled, with the owner |
| Not for official books | The record never belongs in the official books (see above); the reason is required | The accountant only |

#### When the amounts differ

The management record keeps the real amount and the official entry keeps the documented amount. The app compares the amounts of linked records, and any difference shows in the reconciliation view per record and per person, and in the monthly bridge. Examples: full pay against official payroll, the amount paid against the e-invoice with VAT split out, a December payment against an act signed in January. A difference is never averaged out or hidden; the accountant records how it is settled.

- **Entered once:** every real transaction starts in management. The only records made straight on the official side are the official-only entries above.
- **The gap list:** the reconciliation view shows each record that isn’t posted or marked Not for official books, each posted record whose official amount differs, and each official entry with a management record missing, with its amount, age, the missing document and who is responsible, with totals by company, project and month.
- **Nothing hidden:** no one can delete a record, hide it from the view or change its status without a reason. Corrections are reversals, every change keeps its history, and a closed month is locked.
- **Alerts:** a record still pending after the agreed limit goes to the owner and the accountant in Telegram.
- **Monthly bridge:** each month the view explains the difference between management profit and official profit: timing (an act signed the next month), records not yet documented, amount differences between linked records, records not for official books, and entries that exist only officially.
- **Settling a gap:** how each undocumented payment is settled (for example through official payroll, a civil-law contract with tax withheld, or a cost the company can’t deduct) is the accountant’s decision. The app keeps it visible until it is settled.

### Financial workflows

1. **Supplier purchase:** request and approval, payment from a bank account, goods received into a warehouse. The e-invoice arrives from Didox and is matched to the receipt, and the status moves from Documents pending to Posted.
2. **Payment to a worker, installer or subcontractor:** paid from a cash box or bank account against a project and a person. The record says which document it needs (payroll, civil-law contract and act, or the subcontractor’s invoice), and the reconciliation view shows it until that document is in.
3. **Sale:** contract, acts of completed work and e-invoices sent through Didox and signed by the director, payment received by bank. Project income counts from the signed act.
4. **Payroll:** management pay is worked out from attendance, piecework and brigade reports; official payroll is worked out with its taxes. Each person’s difference between the two shows in the reconciliation view.
5. **Advances and cash:** money handed to a person is an advance in their name. Spending it needs receipts or an advance report, and the daily cash count checks what each person really holds.
6. **Month close:** the accountant works through the reconciliation view, posts what is documented and sends the month to 1C. The owner gets the management report and the bridge to official profit.

### Permissions

| Role | Management module | Official module | Reconciliation view |
| --- | --- | --- | --- |
| Owner | Everything, all companies | Read | Read, sets limits and alert times |
| Director | Own company | Read; signs Didox documents | Read |
| Accountant | Reads every record; can’t change amounts | Posts, sets official status, closes months, runs the 1C exchange | Full; records how each gap is settled |
| Cashier or finance | Enters payments and receipts for their own cash boxes and accounts | None | Their own records |
| Project manager | Own projects: requests, acts, costs | None | Their projects’ gaps |
| Brigade lead or warehouse | Daily reports, issues, receipts | None | Missing documents on their own records |
| Staff | Own pay and advances | None | None |

No role can delete a record, and no role can remove a record from the reconciliation view.

### Reports

- **Owner dashboard:** cash and bank today, what the company owes and is owed, projects ranked by profit, gaps by age.
- **Project report:** contract, acts, money received, costs by destination, profit to date and forecast, estimate against actual.
- **Cash forecast:** money in and out for the coming weeks, by company and project.
- **Debts:** what is owed to and by each supplier, subcontractor, customer and person, by age.
- **People:** pay earned, advances and balances per person, and pay cost per project.
- **Production and installation:** cost per work order, panel and site.
- **Official:** trial balance, balance sheet and profit and loss, VAT purchase and sales books, official payroll, data for the tax and labour portals.
- **Reconciliation:** the gap list and the monthly bridge from management profit to official profit.

### Connection with 1C

The accountant keeps the books in 1C today, so the first step is to send posted records from ENERSI to 1C each month, and 1C stays where the official reports are made. Which exchange fits (1C’s standard EnterpriseData exchange format or its web interface) depends on the 1C configuration and version the accountant uses, which is still to check. Later, if the accountant wants, the official module can take over from 1C on a start date, as the stage plan below describes.

### What the law asks and what the app can connect to

| Area | What is required | How the app connects | Confirmed / to check |
| --- | --- | --- | --- |
| Books and standards | National accounting standards (NAS); NAS 21 chart of accounts is mandatory, the company may add sub-accounts in its accounting policy. IFRS is mandatory only for joint stock companies, banks, insurers and large taxpayers. New national financial reporting standards (NFRS) are being phased in under decree PP-282 of 15 Sep 2025, each with its own start date. | Inside the app: chart of accounts, accounting policy settings, automatic postings, trial balance, balance sheet (form 1), profit and loss (form 2) and the other annual forms | Confirmed: NAS 21 rule, IFRS scope ([Rödl guide](https://www.roedl.com/wp-content/uploads/2026/01/Roedl-Brochure-Accounting-Guide-Uzbekistan-eng.pdf)); NFRS transition and the Ministry’s offer to work with software makers ([Ministry of Economy and Finance](https://gov.uz/en/imv/news/view/244064)). Answered: both companies are VAT payers and not large taxpayers, so IFRS is optional; the app keeps both the NAS 21 chart and the Ministry’s IFRS-style chart. To check: which NFRS already apply to them |
| E-invoices (ESF) | Every legal entity issues an electronic invoice in the ESF system for each sale, VAT payer or not (Tax Code art. 47). Incoming invoices must be answered within 10 days. From 1 Jan 2026 each VAT invoice gets a risk level, and input VAT on high-risk invoices is recoverable only after the supplier pays it. | Through a licensed operator (29 on the Tax Committee’s list in Oct 2026). Didox publishes an API with a test environment and a partner token from its account manager; invoices, acts, waybills, powers of attorney and contracts can be created there. Faktura.uz and Soliq Servis had no public API docs. | Confirmed: rules and operator APIs ([Caucasus ERP](https://caucasuserp.com/uz/blog/elektronnye-scheta-faktury-uzbekistan), [EY 2026 tax updates](https://www.ey.com/en_uz/technical/tax-alerts/2026/01/uzbekistan-tax-updates-2026), [operator price table](https://buxgalter.uz/ru/publish/doc/text171838_kak_opredelitsya_s_operatorom_esf_sravnitelnaya_tablica)). Answered: both companies use Didox only, and the director signs all documents. To check: Didox API terms and price, and whether the director can sign from inside the app or only in Didox |
| Tax reports | VAT, profit tax, PIT, social tax and financial statements are filed in the taxpayer cabinet (my.soliq.uz, some reports on my3.soliq.uz). From 2026 the tax authority prepares PIT, social tax, VAT and turnover tax returns itself; the company stays responsible and has 5 business days to correct them. | No public API for filing reports was found. The app prepares the figures and a reconciliation against the returns the tax authority prepares; the accountant files or confirms them in the cabinet. | Confirmed: auto-prepared returns ([EY](https://www.ey.com/en_uz/technical/tax-alerts/2026/01/uzbekistan-tax-updates-2026)); filing through the cabinets ([Buxgalter.uz](https://buxgalter.uz/publish/group5025_kabinet_nalogoplatelshchika)). Answered: all reports are filed by hand, electronically. To check: the Tax Committee’s page on integration with its central database could not be opened; ask whether report upload or data exchange is open to private software |
| Staff records (my.mehnat.uz) | Use of the Unified National Labour System is mandatory and free. Staffing table and positions go in the system; paper contracts are registered within 5 working days, terminations within 3, each signed with the employer’s digital key. From 1 Jan 2026 all leave is registered there too. | No employer API in the regulation. The app keeps staff, positions and contracts, shows what still has to be registered, and HR enters it in my.mehnat.uz. | Confirmed: Cabinet of Ministers resolution No. 971 of 5 Dec 2019 ([lex.uz](https://lex.uz/en/docs/4630025)), leave rule ([EY payroll update](https://www.ey.com/en_uz/technical/tax-alerts/2026/02/uzbekistan-legislative-updates-payroll-labor-december-2025-january-2026)). To check: whether the ministry offers any data exchange for larger employers |
| Payroll taxes | Employee PIT is withheld from salary (12% for residents in Aug 2026). The employer pays social tax on payroll (12% for most companies in Aug 2026). From 1 Jan 2026 the state social insurance contribution comes from part of the PIT. From 1 Jul 2026 the employer pays the first 5 days of each sick leave, the State Fund the rest. Individual pension contributions (INPS) are sent as a register through nps.xb.uz. | Inside the app: official payroll beside today’s pay rules, with rates kept in a settings table by date, not written into the code | Confirmed: rates ([PwC PIT](https://taxsummaries.pwc.com/republic-of-uzbekistan/individual/taxes-on-personal-income), [PwC social tax](https://taxsummaries.pwc.com/republic-of-uzbekistan/individual/other-taxes)), social insurance and sick leave ([EY payroll update](https://www.ey.com/en_uz/technical/tax-alerts/2026/02/uzbekistan-legislative-updates-payroll-labor-december-2025-january-2026)). To check: current INPS rule and file format |
| Cash registers | Sales paid in cash or by card from individuals need a fiscal receipt from an online cash register or a registered virtual cash register. Retail software that issues receipts must be integrated with the fiscal data operator and listed in the State Register. Bank transfers between companies appear to be outside these rules. | Not needed now. If sales to individuals ever start, use a registered cash register and bring its receipts into the app; don’t make ENERSI a cash register itself | Confirmed: resolution No. 943 of 23 Nov 2019 ([lex.uz](https://lex.uz/en/docs/4603329)), registration steps ([Buxgalter.uz](https://buxgalter.uz/oz/publish/doc/text195345_avtomatlashtirish_dasturlarini_soliq_organlarining_ahborot_tizimlari_bilan_integraciya_qilish_talablari)). Answered: neither company sells to individuals; all sales are by contract and paid by bank transfer, so these rules don’t apply |
| Digital signatures | E-invoices, acts, reports and my.mehnat records are signed with E-IMZO keys, issued through the Tax Committee’s service centres for up to 24 months. | Signing with the employee’s own key on their computer is the safer default; signing on the server is possible for bulk sending but needs strict key rules | Confirmed: key issue and term ([Caucasus ERP](https://caucasuserp.com/uz/blog/elektronnye-scheta-faktury-uzbekistan)), signing options ([AI-IT](https://ai-it.uz/blog/api-didox)). Answered: the director signs all documents. To check: whether the director’s key will be used from the app, or another person gets a key |

No certificate for accounting software used for official books was found, apart from the cash register rule above; primary documents must still use the approved forms. The Ministry of Economy and Finance invites software makers to align with the new standards.

### Where it fits in the stages

- **Stage 1 (rules and lists):** add the working chart of accounts, accounting policy, each company’s tax details, product classification codes (IKPU) on catalog items and tax IDs on counterparties.
- **Stage 2 (database):** every record gets its management tags and its official status from the start, and official entries are their own table linked to management records, so nothing has to be rebuilt later.
- **Stage 3 (cash):** bank statements and advance reports. There is no official cash box: advances are paid through the bank account and tracked today in Excel and 1C. The daily cash count is a management check, and the reconciliation view goes live here, so any cash spent without documents shows from the first day.
- **Stage 4 (purchasing and stock):** incoming e-invoices from the operator matched to receipts within the 10-day window.
- **Stages 5 and 6 (projects, production):** outgoing e-invoices, acts and waybills through the operator.
- **Stage 7 (payroll):** management pay and official payroll side by side, each person’s difference shown, and the my.mehnat checklist.
- **New step before stage 8 (switch off):** posted records go to 1C every month from the first stage that has them. If the accountant later moves the books off 1C: a start date, opening balances imported from 1C, then one full quarter beside 1C with the same reports from both, and the annual forms produced and signed off by the accountant.

### Questions for the accountant who signs the reports

- [x] What tool keeps the official books today (1C, Excel, the cabinets only), and from what date should the app take over?

  Answer: 1C, with some records in Excel. The start date is still to be set.
- [x] Is Enersi or Metal Flow a VAT payer, a turnover tax payer or a large taxpayer?

  Answer: both are VAT payers; neither is a large taxpayer.
- [x] Which e-invoice operator does each company use, and who signs invoices and acts?

  Answer: Didox only; the director signs all documents.
- [x] What is in each company’s current accounting policy and working chart of accounts?

  Answer: the accounting policy has all the needed rules. A copy is needed before stage 1.
- [x] Do either company’s sales go to individuals for cash or by card?

  Answer: no. All sales are by contract and the buyer pays by bank transfer.
- [x] How are cash limits, cash orders and advance reports handled today?

  Answer: there is no cash box. Advances go through the bank account and are tracked in Excel and 1C.
- [x] Which reports are filed by hand now, and which returns does the tax authority already prepare?

  Answer: all reports are filed by hand, electronically. The accountant confirmed that the reports, VAT returns included, are always filed.
- [x] Should the app keep the IFRS-style chart from the Ministry beside NAS 21, or NAS 21 only for now?

  Answer: both.
- [x] Clarify with the accountant: which reports are filed by hand, and what “no declarations” means, since VAT payers file VAT returns.

  Answer: the reports are always filed; “no declarations” was a misunderstanding.
- [x] Clarify with the accountant: the plan’s cash section counts a kassa every day, but officially there is no cash box. How is cash handled in the app recorded in the official books?

  Answer: there is no official cash box, and the cash counted each day is not shown as an official cash account.
- [ ] Agree with the accountant how each kind of undocumented payment is settled (official payroll, civil-law contract and act, advance report, or a cost the company can’t deduct), and how many days a record may stay pending before the owner is alerted.
- [ ] Get a copy of each company’s accounting policy and its 1C chart of accounts.
- [ ] Which 1C configuration and version does the accountant use, and can it take the EnterpriseData exchange?

## Rebuild order, side by side

The new app starts with a copy of all old data and takes over one area at a time; the old app keeps running until the last area moves.

**How the two apps live together:**

- A migration script copies `storage.json` into the new database every night, cleaning units and stock history on the way. It runs again and again, so problems show up early.
- When an area goes live in the new app, its old screens become **read-only**. Each record has one home at a time, so nothing is entered twice.
- Until a later area moves, the new app reads that area’s data from the nightly copy (for example, salaries owed, before payroll moves).

| Stage | What happens | Ready for the next stage when |
| --- | --- | --- |
| 0. Now, in the old app | The team changes how it enters data: workshop jobs split into work orders, every material issue recorded, cash closed daily, contract amounts corrected. No code changes. | Every hour and material on the Sherin metal cabinet work order is logged for 2 weeks, and the cost of one piece comes out |
| 1. Rules and lists | Destinations list, units, catalog, roles and approvals; a responsible person for each module | The owner approves the rules in writing |
| 2. New database and copy | PostgreSQL, change history, nightly copy of the old data | Old and new balances match |
| 3. Cash | Destination required, daily close, debts between companies, project balances | A month of cash closes with no difference |
| 4. Purchasing and stock | Request, offers, approval, contract annex, receipt, payment; issue documents; stock count | Counted stock matches the app |
| 5. Projects and installation | Estimate against actual cost, daily brigade reports, acts of completed work | Every active project’s profit is visible |
| 6. Production | Orders, recipes, finished goods, waybills, workshop cost split | Every panel has a cost |
| 7. Payroll and attendance | The rules that work today move over | One month’s payroll is the same in both apps |
| 8. Switch off | Old app becomes an archive | All areas live for one month |

Stages 0 to 7 are the owner’s order (Dec 29), and each starts only when the one before meets its condition. They replace the earlier phases in four ways: the reports-first phase is dropped, a rules-and-lists stage comes first, projects and installation move before production, and stage 0 changes how the team works in the old app now. Stage 0 changes how people enter data, not the code, so it fits your rule not to change anything in the old app (Dec 29). Cash still comes before purchasing and stock, as you chose on Dec 18. During the rebuild the old app gets fixes only, no new features (you agreed, Dec 18).

### Working rules from the owner

- No record is deleted or written over; a correction is a new record that shows who made it and when (the editing rules above follow this).
- Balances are never changed by hand; they are calculated from documents.
- Each material has one base unit.
- Entry must be fast: common destinations are preselected and everything works from a phone. If entry is hard, people go back to Excel.
- New ideas go on a list and wait for their stage.
- The old backup holds staff and company card numbers, so it is sent with care, and the new app hides them.
- Each module needs a responsible person on the ENERSI side, or the work rests on one or two people.
- If a contract is drawn up, the new app is written down as separate work from fixing the old one.

## Recommended tech approach

Keep the language you and I already work in (TypeScript and Next.js), and change what’s underneath: a real database, ledgers, tests and a safe way to release.

| Part | Choice | Why |
| --- | --- | --- |
| Database | PostgreSQL | Saves each record on its own, safely, even when many people work at once; fast with millions of rows |
| Data access | Drizzle ORM, with database rules (keys, checks, no negative stock) | The database itself refuses bad data, not just the screen |
| Money and stock | Ledger tables: entries in, entries out, reversals, period close | Balances can always be rebuilt and explained |
| App | Next.js with server-side lists (search, filters and paging on the server) | Pages load only what they show, so they stay fast as data grows |
| Look | One design system (Tailwind and shadcn/ui), one table, form and dialog style everywhere, Uzbek Cyrillic first | Every page looks and behaves the same |
| Phone | Installable web app (PWA) for attendance, daily brigade reports and warehouse receipts; approvals through a Telegram bot | Foremen and storekeepers work where the work is |
| Change history | Automatic log of every change, with a screen for the owner | Answers “who changed this?” in seconds |
| Quality | Automated tests for every money and stock rule; a staging copy with real data | Bugs are caught before users see them |
| Releases | Code on GitHub; checks run on each change; releases go out once a day after work hours, not from one PC | No mid-task errors; anyone with access can release |
| Backups | Nightly database backup kept off the server, with a tested restore | A bad day can be undone |

**Other options worth a look before you commit:**

- **Buy instead of build:** 1C or Odoo cover purchasing, stock, cash and payroll out of the box. They cost licences or setup time and bend less to your workflows, but you would stop being the only developer. *(Not researched yet.)*
- **Fix in place:** move the old app onto a database without redesigning flows. Faster, but it keeps the purchase, stock and cash design that causes the gaps.

## Open questions

The owner’s questions (Dec 29), still to settle with him:

- [ ] Panel price from the workshop to a site: decided as cost plus markup, but the markup isn’t set yet.
- [ ] Panels assembled with Cloud Energy: who adds the materials and labour, and how are they accounted for?
- [ ] When the owner’s personal work uses ENERSI staff or materials, how is it settled?
- [ ] Which costs need the owner’s approval, and above what amount?
- [ ] What is the most an employee can take as an advance in a month?
- [ ] Are office and management costs split across projects by working days or by revenue?
- [ ] What is the standard repayment term for a loan between projects?
- [ ] What percentage is the workshop markup?

Your questions, which can wait until each phase starts:

1. **Who uses it:** which people use the app every day, and on a phone or a computer?
2. **Cash count:** the owner wants the kassa counted and closed every day; who signs off the count?
3. **Units:** what is the right unit for each metal item (tonnes, kilograms or pieces), and how are they converted?
4. **Outside systems:** e-invoices, tax and labour reporting and 1C are now in Management and official accounting; is an export to a bank still needed?
5. **Language:** Uzbek Cyrillic only, or Latin too?
6. **IxaSales:** should the new ENERSI share anything with IxaSales, such as logins or customers?
