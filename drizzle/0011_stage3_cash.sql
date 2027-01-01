CREATE TABLE "core"."cash_day_closes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cash_account_id" uuid NOT NULL,
	"day" date NOT NULL,
	"expected" numeric(20, 2) NOT NULL,
	"counted" numeric(20, 2) NOT NULL,
	"difference" numeric(20, 2) GENERATED ALWAYS AS (counted - expected) STORED NOT NULL,
	"note" text,
	"closed_by" uuid,
	"reopened_at" timestamp with time zone,
	"reopened_by" uuid,
	"reopen_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "cash_day_closes_diff_note_ck" CHECK ("core"."cash_day_closes"."counted" = "core"."cash_day_closes"."expected" or coalesce(btrim("core"."cash_day_closes"."note"), '') <> ''),
	CONSTRAINT "cash_day_closes_reopen_ck" CHECK ("core"."cash_day_closes"."reopened_at" is null or coalesce(btrim("core"."cash_day_closes"."reopen_reason"), '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."cash_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text,
	"company_id" uuid NOT NULL,
	"cash_account_id" uuid NOT NULL,
	"entry_date" date NOT NULL,
	"kind" text NOT NULL,
	"amount" numeric(20, 2) NOT NULL,
	"signed_amount" numeric(20, 2) GENERATED ALWAYS AS (case when kind in ('customer_in','transfer_in','founder_in','other_income','opening') then amount else -amount end * case when reversal_of_id is null then 1 else -1 end) STORED NOT NULL,
	"partner_id" uuid,
	"entry_type_id" uuid,
	"project_id" uuid,
	"cost_centre_id" uuid,
	"counter_account_id" uuid,
	"transfer_id" uuid,
	"payee" text,
	"comment" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"reversal_of_id" uuid,
	"official_status" text DEFAULT 'no_documents' NOT NULL,
	"doc_due_date" date,
	"doc_responsible_id" uuid,
	"official_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "cash_entries_legacy_id_unique" UNIQUE("legacy_id"),
	CONSTRAINT "cash_entries_amount_ck" CHECK ("core"."cash_entries"."amount" > 0),
	CONSTRAINT "cash_entries_kind_ck" CHECK ("core"."cash_entries"."kind" in ('customer_in','supplier_out','expense','salary','transfer_in','transfer_out','founder_in','founder_out','other_income','opening')),
	CONSTRAINT "cash_entries_status_ck" CHECK ("core"."cash_entries"."status" in ('draft','approved','cancelled')),
	CONSTRAINT "cash_entries_official_ck" CHECK ("core"."cash_entries"."official_status" in ('posted','documents_pending','no_documents','not_official')),
	CONSTRAINT "cash_entries_not_official_ck" CHECK ("core"."cash_entries"."official_status" <> 'not_official' or coalesce(btrim("core"."cash_entries"."official_note"), '') <> ''),
	CONSTRAINT "cash_entries_pending_ck" CHECK ("core"."cash_entries"."official_status" <> 'documents_pending' or "core"."cash_entries"."doc_due_date" is not null),
	CONSTRAINT "cash_entries_cancel_ck" CHECK ("core"."cash_entries"."status" <> 'cancelled' or coalesce(btrim("core"."cash_entries"."cancel_reason"), '') <> ''),
	CONSTRAINT "cash_entries_one_dest_ck" CHECK ("core"."cash_entries"."project_id" is null or "core"."cash_entries"."cost_centre_id" is null),
	CONSTRAINT "cash_entries_partner_ck" CHECK ("core"."cash_entries"."kind" not in ('customer_in','supplier_out') or "core"."cash_entries"."partner_id" is not null),
	CONSTRAINT "cash_entries_type_ck" CHECK (("core"."cash_entries"."kind" in ('expense','other_income')) = ("core"."cash_entries"."entry_type_id" is not null)),
	CONSTRAINT "cash_entries_expense_dest_ck" CHECK ("core"."cash_entries"."kind" <> 'expense' or "core"."cash_entries"."project_id" is not null or "core"."cash_entries"."cost_centre_id" is not null),
	CONSTRAINT "cash_entries_transfer_ck" CHECK (("core"."cash_entries"."kind" in ('transfer_in','transfer_out')) = ("core"."cash_entries"."transfer_id" is not null and "core"."cash_entries"."counter_account_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "core"."official_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"entry_date" date NOT NULL,
	"amount" numeric(20, 2) NOT NULL,
	"debit_account" text,
	"credit_account" text,
	"document_ref" text,
	"description" text,
	"kind" text NOT NULL,
	"reason" text,
	"status" text DEFAULT 'posted' NOT NULL,
	"cancel_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "official_entries_amount_ck" CHECK ("core"."official_entries"."amount" > 0),
	CONSTRAINT "official_entries_kind_ck" CHECK ("core"."official_entries"."kind" in ('linked','official_only','unmatched')),
	CONSTRAINT "official_entries_status_ck" CHECK ("core"."official_entries"."status" in ('posted','cancelled')),
	CONSTRAINT "official_entries_reason_ck" CHECK ("core"."official_entries"."kind" <> 'official_only' or coalesce(btrim("core"."official_entries"."reason"), '') <> ''),
	CONSTRAINT "official_entries_cancel_ck" CHECK ("core"."official_entries"."status" <> 'cancelled' or coalesce(btrim("core"."official_entries"."cancel_reason"), '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."official_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"official_entry_id" uuid NOT NULL,
	"cash_entry_id" uuid NOT NULL,
	"amount" numeric(20, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "official_links_amount_ck" CHECK ("core"."official_links"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "core"."project_loan_repayments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"loan_id" uuid NOT NULL,
	"repaid_on" date NOT NULL,
	"amount" numeric(20, 2) NOT NULL,
	"status" text DEFAULT 'approved' NOT NULL,
	"created_by" uuid,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "project_loan_repayments_amount_ck" CHECK ("core"."project_loan_repayments"."amount" > 0),
	CONSTRAINT "project_loan_repayments_status_ck" CHECK ("core"."project_loan_repayments"."status" in ('approved','cancelled')),
	CONSTRAINT "project_loan_repayments_cancel_ck" CHECK ("core"."project_loan_repayments"."status" <> 'cancelled' or coalesce(btrim("core"."project_loan_repayments"."cancel_reason"), '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."project_loans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text DEFAULT 'loan' NOT NULL,
	"loan_date" date NOT NULL,
	"lender_company_id" uuid NOT NULL,
	"lender_project_id" uuid,
	"lender_cost_centre_id" uuid,
	"borrower_company_id" uuid NOT NULL,
	"borrower_project_id" uuid,
	"borrower_cost_centre_id" uuid,
	"amount" numeric(20, 2) NOT NULL,
	"due_date" date,
	"reason" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "project_loans_amount_ck" CHECK ("core"."project_loans"."amount" > 0),
	CONSTRAINT "project_loans_kind_ck" CHECK ("core"."project_loans"."kind" in ('loan','opening')),
	CONSTRAINT "project_loans_status_ck" CHECK ("core"."project_loans"."status" in ('draft','approved','cancelled')),
	CONSTRAINT "project_loans_lender_one_ck" CHECK ("core"."project_loans"."lender_project_id" is null or "core"."project_loans"."lender_cost_centre_id" is null),
	CONSTRAINT "project_loans_borrower_one_ck" CHECK ("core"."project_loans"."borrower_project_id" is null or "core"."project_loans"."borrower_cost_centre_id" is null),
	CONSTRAINT "project_loans_sides_ck" CHECK (("core"."project_loans"."lender_company_id", "core"."project_loans"."lender_project_id", "core"."project_loans"."lender_cost_centre_id") is distinct from ("core"."project_loans"."borrower_company_id", "core"."project_loans"."borrower_project_id", "core"."project_loans"."borrower_cost_centre_id")),
	CONSTRAINT "project_loans_due_ck" CHECK ("core"."project_loans"."kind" <> 'loan' or ("core"."project_loans"."due_date" is not null and "core"."project_loans"."due_date" >= "core"."project_loans"."loan_date")),
	CONSTRAINT "project_loans_cancel_ck" CHECK ("core"."project_loans"."status" <> 'cancelled' or coalesce(btrim("core"."project_loans"."cancel_reason"), '') <> '')
);
--> statement-breakpoint
CREATE TABLE "core"."bank_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cash_account_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"file_hash" text NOT NULL,
	"format" text NOT NULL,
	"period_from" date,
	"period_to" date,
	"opening_balance" numeric(20, 2),
	"closing_balance" numeric(20, 2),
	"line_count" integer NOT NULL,
	"new_lines" integer NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "bank_imports_format_ck" CHECK ("core"."bank_imports"."format" in ('1c','table'))
);
--> statement-breakpoint
CREATE TABLE "core"."bank_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"cash_account_id" uuid NOT NULL,
	"line_date" date NOT NULL,
	"direction" text NOT NULL,
	"amount" numeric(20, 2) NOT NULL,
	"signed_amount" numeric(20, 2) GENERATED ALWAYS AS (case when direction = 'in' then amount else -amount end) STORED NOT NULL,
	"doc_number" text,
	"counterparty_name" text,
	"counterparty_tax_id" text,
	"counterparty_account" text,
	"purpose" text,
	"line_hash" text NOT NULL,
	"partner_id" uuid,
	"status" text DEFAULT 'unmatched' NOT NULL,
	"cash_entry_id" uuid,
	"matched_by" uuid,
	"ignore_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "bank_lines_amount_ck" CHECK ("core"."bank_lines"."amount" > 0),
	CONSTRAINT "bank_lines_direction_ck" CHECK ("core"."bank_lines"."direction" in ('in','out')),
	CONSTRAINT "bank_lines_status_ck" CHECK ("core"."bank_lines"."status" in ('unmatched','matched','ignored')),
	CONSTRAINT "bank_lines_matched_ck" CHECK (("core"."bank_lines"."status" = 'matched') = ("core"."bank_lines"."cash_entry_id" is not null)),
	CONSTRAINT "bank_lines_ignored_ck" CHECK ("core"."bank_lines"."status" <> 'ignored' or coalesce(btrim("core"."bank_lines"."ignore_reason"), '') <> '')
);
--> statement-breakpoint
ALTER TABLE "core"."cash_accounts" ADD COLUMN "bank_account_number" text;--> statement-breakpoint
ALTER TABLE "core"."cash_day_closes" ADD CONSTRAINT "cash_day_closes_cash_account_id_cash_accounts_id_fk" FOREIGN KEY ("cash_account_id") REFERENCES "core"."cash_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_day_closes" ADD CONSTRAINT "cash_day_closes_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_day_closes" ADD CONSTRAINT "cash_day_closes_reopened_by_users_id_fk" FOREIGN KEY ("reopened_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_cash_account_id_cash_accounts_id_fk" FOREIGN KEY ("cash_account_id") REFERENCES "core"."cash_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "core"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_entry_type_id_cash_entry_types_id_fk" FOREIGN KEY ("entry_type_id") REFERENCES "core"."cash_entry_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "core"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_cost_centre_id_cost_centres_id_fk" FOREIGN KEY ("cost_centre_id") REFERENCES "core"."cost_centres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_counter_account_id_cash_accounts_id_fk" FOREIGN KEY ("counter_account_id") REFERENCES "core"."cash_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_reversal_of_id_cash_entries_id_fk" FOREIGN KEY ("reversal_of_id") REFERENCES "core"."cash_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_entries" ADD CONSTRAINT "cash_entries_doc_responsible_id_users_id_fk" FOREIGN KEY ("doc_responsible_id") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."official_entries" ADD CONSTRAINT "official_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."official_entries" ADD CONSTRAINT "official_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."official_links" ADD CONSTRAINT "official_links_official_entry_id_official_entries_id_fk" FOREIGN KEY ("official_entry_id") REFERENCES "core"."official_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."official_links" ADD CONSTRAINT "official_links_cash_entry_id_cash_entries_id_fk" FOREIGN KEY ("cash_entry_id") REFERENCES "core"."cash_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loan_repayments" ADD CONSTRAINT "project_loan_repayments_loan_id_project_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "core"."project_loans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loan_repayments" ADD CONSTRAINT "project_loan_repayments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loan_repayments" ADD CONSTRAINT "project_loan_repayments_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_lender_company_id_companies_id_fk" FOREIGN KEY ("lender_company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_lender_project_id_projects_id_fk" FOREIGN KEY ("lender_project_id") REFERENCES "core"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_lender_cost_centre_id_cost_centres_id_fk" FOREIGN KEY ("lender_cost_centre_id") REFERENCES "core"."cost_centres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_borrower_company_id_companies_id_fk" FOREIGN KEY ("borrower_company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_borrower_project_id_projects_id_fk" FOREIGN KEY ("borrower_project_id") REFERENCES "core"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_borrower_cost_centre_id_cost_centres_id_fk" FOREIGN KEY ("borrower_cost_centre_id") REFERENCES "core"."cost_centres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."project_loans" ADD CONSTRAINT "project_loans_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."bank_imports" ADD CONSTRAINT "bank_imports_cash_account_id_cash_accounts_id_fk" FOREIGN KEY ("cash_account_id") REFERENCES "core"."cash_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."bank_imports" ADD CONSTRAINT "bank_imports_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."bank_lines" ADD CONSTRAINT "bank_lines_import_id_bank_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "core"."bank_imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."bank_lines" ADD CONSTRAINT "bank_lines_cash_account_id_cash_accounts_id_fk" FOREIGN KEY ("cash_account_id") REFERENCES "core"."cash_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."bank_lines" ADD CONSTRAINT "bank_lines_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "core"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."bank_lines" ADD CONSTRAINT "bank_lines_cash_entry_id_cash_entries_id_fk" FOREIGN KEY ("cash_entry_id") REFERENCES "core"."cash_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."bank_lines" ADD CONSTRAINT "bank_lines_matched_by_users_id_fk" FOREIGN KEY ("matched_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_day_closes_active_ux" ON "core"."cash_day_closes" USING btree ("cash_account_id","day") WHERE "core"."cash_day_closes"."reopened_at" is null;--> statement-breakpoint
CREATE INDEX "cash_entries_account_date_ix" ON "core"."cash_entries" USING btree ("cash_account_id","entry_date");--> statement-breakpoint
CREATE INDEX "cash_entries_project_ix" ON "core"."cash_entries" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "cash_entries_official_ix" ON "core"."cash_entries" USING btree ("official_status");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_entries_one_reversal_ux" ON "core"."cash_entries" USING btree ("reversal_of_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_entries_one_opening_ux" ON "core"."cash_entries" USING btree ("cash_account_id","company_id") WHERE "core"."cash_entries"."kind" = 'opening' and "core"."cash_entries"."status" <> 'cancelled';--> statement-breakpoint
CREATE INDEX "official_entries_company_date_ix" ON "core"."official_entries" USING btree ("company_id","entry_date");--> statement-breakpoint
CREATE UNIQUE INDEX "official_links_pair_ux" ON "core"."official_links" USING btree ("official_entry_id","cash_entry_id");--> statement-breakpoint
CREATE INDEX "official_links_cash_ix" ON "core"."official_links" USING btree ("cash_entry_id");--> statement-breakpoint
CREATE INDEX "project_loan_repayments_loan_ix" ON "core"."project_loan_repayments" USING btree ("loan_id");--> statement-breakpoint
CREATE INDEX "project_loans_lender_ix" ON "core"."project_loans" USING btree ("lender_project_id");--> statement-breakpoint
CREATE INDEX "project_loans_borrower_ix" ON "core"."project_loans" USING btree ("borrower_project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_imports_file_ux" ON "core"."bank_imports" USING btree ("cash_account_id","file_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_lines_once_ux" ON "core"."bank_lines" USING btree ("cash_account_id","line_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_lines_entry_ux" ON "core"."bank_lines" USING btree ("cash_entry_id");--> statement-breakpoint
CREATE INDEX "bank_lines_status_ix" ON "core"."bank_lines" USING btree ("cash_account_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_accounts_bank_number_ux" ON "core"."cash_accounts" USING btree ("bank_account_number");