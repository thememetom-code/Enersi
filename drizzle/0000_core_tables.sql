CREATE SCHEMA "audit";
--> statement-breakpoint
CREATE SCHEMA "core";
--> statement-breakpoint
CREATE SCHEMA "legacy";
--> statement-breakpoint
CREATE TABLE "core"."companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"legacy_id" text,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'company' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "companies_legacy_id_unique" UNIQUE("legacy_id"),
	CONSTRAINT "companies_code_unique" UNIQUE("code"),
	CONSTRAINT "companies_kind_ck" CHECK ("core"."companies"."kind" in ('company','owner'))
);
--> statement-breakpoint
CREATE TABLE "core"."company_bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bank_name" text NOT NULL,
	"bank_code" text,
	"account_number" text NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "company_bank_accounts_dates_ck" CHECK ("core"."company_bank_accounts"."valid_to" is null or "core"."company_bank_accounts"."valid_to" > "core"."company_bank_accounts"."valid_from"),
	CONSTRAINT "company_bank_accounts_number_ck" CHECK ("core"."company_bank_accounts"."account_number" ~ '^[0-9]{20}$'),
	CONSTRAINT "company_bank_accounts_code_ck" CHECK ("core"."company_bank_accounts"."bank_code" is null or "core"."company_bank_accounts"."bank_code" ~ '^[0-9]{5}$')
);
--> statement-breakpoint
CREATE TABLE "core"."company_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"legal_form" text,
	"tax_id" text,
	"address" text,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "company_details_dates_ck" CHECK ("core"."company_details"."valid_to" is null or "core"."company_details"."valid_to" > "core"."company_details"."valid_from"),
	CONSTRAINT "company_details_tax_id_ck" CHECK ("core"."company_details"."tax_id" is null or "core"."company_details"."tax_id" ~ '^[0-9]{9}$')
);
--> statement-breakpoint
CREATE TABLE "core"."groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "core"."investor_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"investor_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"share_percent" numeric(7, 4) NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "investor_shares_pct_ck" CHECK ("core"."investor_shares"."share_percent" > 0 and "core"."investor_shares"."share_percent" <= 100),
	CONSTRAINT "investor_shares_dates_ck" CHECK ("core"."investor_shares"."valid_to" is null or "core"."investor_shares"."valid_to" > "core"."investor_shares"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "core"."investors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"phone" text,
	"note" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "core"."settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"scope_type" text DEFAULT 'global' NOT NULL,
	"scope_id" uuid,
	"value" jsonb NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "settings_scope_ck" CHECK ("core"."settings"."scope_type" in ('global','company','product_group','project')),
	CONSTRAINT "settings_scope_id_ck" CHECK (("core"."settings"."scope_type" = 'global') = ("core"."settings"."scope_id" is null)),
	CONSTRAINT "settings_dates_ck" CHECK ("core"."settings"."valid_to" is null or "core"."settings"."valid_to" > "core"."settings"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "core"."approval_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"area" text NOT NULL,
	"action" text NOT NULL,
	"company_id" uuid,
	"min_amount" numeric(20, 2),
	"checker_role_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "approval_rules_amount_ck" CHECK ("core"."approval_rules"."min_amount" is null or "core"."approval_rules"."min_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "core"."legacy_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text NOT NULL,
	"name" text NOT NULL,
	"login" text,
	"role" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "legacy_users_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "core"."permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid NOT NULL,
	"area" text NOT NULL,
	"can_view" boolean DEFAULT false NOT NULL,
	"can_create" boolean DEFAULT false NOT NULL,
	"can_approve" boolean DEFAULT false NOT NULL,
	"can_change_approved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "permissions_implies_view_ck" CHECK ("core"."permissions"."can_view" or not ("core"."permissions"."can_create" or "core"."permissions"."can_approve" or "core"."permissions"."can_change_approved"))
);
--> statement-breakpoint
CREATE TABLE "core"."roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"is_system" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "roles_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "core"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"stage" text DEFAULT 'full' NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"ip" text,
	"user_agent" text,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "sessions_stage_ck" CHECK ("core"."sessions"."stage" in ('full','totp','totp_setup'))
);
--> statement-breakpoint
CREATE TABLE "core"."sign_in_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid,
	"identifier" text NOT NULL,
	"success" boolean NOT NULL,
	"reason" text NOT NULL,
	"ip" text,
	"user_agent" text
);
--> statement-breakpoint
CREATE TABLE "core"."user_company_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "core"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"email" text,
	"phone" text,
	"password_hash" text NOT NULL,
	"totp_secret" text,
	"totp_enabled_at" timestamp with time zone,
	"totp_last_step" integer,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"locale" text DEFAULT 'cyrl' NOT NULL,
	"theme" text DEFAULT 'navy' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "users_login_ck" CHECK ("core"."users"."email" is not null or "core"."users"."phone" is not null),
	CONSTRAINT "users_email_ck" CHECK ("core"."users"."email" is null or ("core"."users"."email" = lower("core"."users"."email") and "core"."users"."email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
	CONSTRAINT "users_phone_ck" CHECK ("core"."users"."phone" is null or "core"."users"."phone" ~ '^\+[0-9]{9,15}$'),
	CONSTRAINT "users_locale_ck" CHECK ("core"."users"."locale" in ('cyrl','latn')),
	CONSTRAINT "users_theme_ck" CHECK ("core"."users"."theme" in ('navy','green','graphite','violet'))
);
--> statement-breakpoint
CREATE TABLE "core"."cash_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text,
	"company_id" uuid,
	"name" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"ownership" text DEFAULT 'company' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "cash_accounts_legacy_id_unique" UNIQUE("legacy_id"),
	CONSTRAINT "cash_accounts_kind_ck" CHECK ("core"."cash_accounts"."kind" in ('cash','bank','card','other')),
	CONSTRAINT "cash_accounts_ownership_ck" CHECK ("core"."cash_accounts"."ownership" in ('company','shared','founder')),
	CONSTRAINT "cash_accounts_company_ck" CHECK ("core"."cash_accounts"."ownership" <> 'company' or "core"."cash_accounts"."company_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "core"."categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text,
	"parent_id" uuid,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "categories_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "core"."districts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"region_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "core"."item_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"unit" text NOT NULL,
	"factor" numeric(24, 8) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "item_units_factor_ck" CHECK ("core"."item_units"."factor" > 0)
);
--> statement-breakpoint
CREATE TABLE "core"."items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text,
	"category_id" uuid,
	"name" text NOT NULL,
	"sku" text,
	"base_unit" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "items_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "core"."partner_duplicates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partner_a_id" uuid NOT NULL,
	"partner_b_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "partner_duplicates_order_ck" CHECK ("core"."partner_duplicates"."partner_a_id" < "core"."partner_duplicates"."partner_b_id"),
	CONSTRAINT "partner_duplicates_status_ck" CHECK ("core"."partner_duplicates"."status" in ('open','not_duplicate','merged'))
);
--> statement-breakpoint
CREATE TABLE "core"."partners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text,
	"name" text NOT NULL,
	"tax_id" text,
	"is_customer" boolean DEFAULT false NOT NULL,
	"is_supplier" boolean DEFAULT false NOT NULL,
	"phone" text,
	"address" text,
	"note" text,
	"merged_into_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "partners_legacy_id_unique" UNIQUE("legacy_id"),
	CONSTRAINT "partners_tax_id_ck" CHECK ("core"."partners"."tax_id" is null or "core"."partners"."tax_id" ~ '^[0-9]{9}$|^[0-9]{14}$')
);
--> statement-breakpoint
CREATE TABLE "core"."projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"region_id" uuid,
	"district_id" uuid,
	"legacy_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "projects_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "core"."regions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "regions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "core"."unit_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "unit_issues_status_ck" CHECK ("core"."unit_issues"."status" in ('open','resolved'))
);
--> statement-breakpoint
CREATE TABLE "core"."units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"dimension" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "units_code_unique" UNIQUE("code"),
	CONSTRAINT "units_dimension_ck" CHECK ("core"."units"."dimension" in ('mass','count','length','area','volume','time'))
);
--> statement-breakpoint
CREATE TABLE "core"."warehouses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_id" text,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "warehouses_legacy_id_unique" UNIQUE("legacy_id")
);
--> statement-breakpoint
CREATE TABLE "audit"."change_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid,
	"source" text NOT NULL,
	"table_name" text NOT NULL,
	"record_id" text NOT NULL,
	"action" text NOT NULL,
	"changes" jsonb NOT NULL,
	"tx_id" text NOT NULL,
	CONSTRAINT "change_log_action_ck" CHECK ("audit"."change_log"."action" in ('create','update','archive','restore'))
);
--> statement-breakpoint
CREATE TABLE "core"."import_findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"ok" boolean NOT NULL,
	"expected" text,
	"actual" text,
	"detail" jsonb
);
--> statement-breakpoint
CREATE TABLE "core"."import_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"source_file" text NOT NULL,
	"source_sha256" text,
	"source_bytes" integer,
	"raw_path" text,
	"stats" jsonb,
	"error" text,
	"alert_sent" boolean DEFAULT false NOT NULL,
	CONSTRAINT "import_runs_status_ck" CHECK ("core"."import_runs"."status" in ('running','ok','mismatch','failed'))
);
--> statement-breakpoint
CREATE TABLE "audit"."legacy_changes" (
	"legacy_id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone,
	"user_legacy_id" text,
	"user_name" text,
	"entity" text,
	"record_ref" text,
	"action" text,
	"summary" text,
	"raw" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legacy"."registry" (
	"type" text PRIMARY KEY NOT NULL,
	"table_name" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_run_id" uuid,
	"row_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "registry_table_name_unique" UNIQUE("table_name")
);
--> statement-breakpoint
ALTER TABLE "core"."companies" ADD CONSTRAINT "companies_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "core"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."company_bank_accounts" ADD CONSTRAINT "company_bank_accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."company_details" ADD CONSTRAINT "company_details_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."investor_shares" ADD CONSTRAINT "investor_shares_investor_id_investors_id_fk" FOREIGN KEY ("investor_id") REFERENCES "core"."investors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."investor_shares" ADD CONSTRAINT "investor_shares_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."approval_rules" ADD CONSTRAINT "approval_rules_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."approval_rules" ADD CONSTRAINT "approval_rules_checker_role_id_roles_id_fk" FOREIGN KEY ("checker_role_id") REFERENCES "core"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."permissions" ADD CONSTRAINT "permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "core"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."sign_in_events" ADD CONSTRAINT "sign_in_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."user_company_roles" ADD CONSTRAINT "user_company_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."user_company_roles" ADD CONSTRAINT "user_company_roles_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."user_company_roles" ADD CONSTRAINT "user_company_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "core"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_accounts" ADD CONSTRAINT "cash_accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "core"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."districts" ADD CONSTRAINT "districts_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "core"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."item_units" ADD CONSTRAINT "item_units_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "core"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."item_units" ADD CONSTRAINT "item_units_unit_units_code_fk" FOREIGN KEY ("unit") REFERENCES "core"."units"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."items" ADD CONSTRAINT "items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "core"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."items" ADD CONSTRAINT "items_base_unit_units_code_fk" FOREIGN KEY ("base_unit") REFERENCES "core"."units"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."partner_duplicates" ADD CONSTRAINT "partner_duplicates_partner_a_id_partners_id_fk" FOREIGN KEY ("partner_a_id") REFERENCES "core"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."partner_duplicates" ADD CONSTRAINT "partner_duplicates_partner_b_id_partners_id_fk" FOREIGN KEY ("partner_b_id") REFERENCES "core"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."partner_duplicates" ADD CONSTRAINT "partner_duplicates_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."partners" ADD CONSTRAINT "partners_merged_into_id_partners_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "core"."partners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD CONSTRAINT "projects_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD CONSTRAINT "projects_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "core"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD CONSTRAINT "projects_district_id_districts_id_fk" FOREIGN KEY ("district_id") REFERENCES "core"."districts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."unit_issues" ADD CONSTRAINT "unit_issues_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "core"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."unit_issues" ADD CONSTRAINT "unit_issues_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."warehouses" ADD CONSTRAINT "warehouses_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."import_findings" ADD CONSTRAINT "import_findings_run_id_import_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "core"."import_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_details_one_current_ux" ON "core"."company_details" USING btree ("company_id") WHERE "core"."company_details"."valid_to" is null;--> statement-breakpoint
CREATE INDEX "investor_shares_company_ix" ON "core"."investor_shares" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "permissions_role_area_ux" ON "core"."permissions" USING btree ("role_id","area");--> statement-breakpoint
CREATE INDEX "sessions_user_ix" ON "core"."sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sign_in_events_at_ix" ON "core"."sign_in_events" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_company_roles_active_ux" ON "core"."user_company_roles" USING btree ("user_id","company_id","role_id") WHERE "core"."user_company_roles"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_ux" ON "core"."users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_ux" ON "core"."users" USING btree ("phone");--> statement-breakpoint
CREATE UNIQUE INDEX "districts_region_name_ux" ON "core"."districts" USING btree ("region_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "item_units_item_unit_ux" ON "core"."item_units" USING btree ("item_id","unit");--> statement-breakpoint
CREATE INDEX "items_name_ix" ON "core"."items" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_duplicates_pair_ux" ON "core"."partner_duplicates" USING btree ("partner_a_id","partner_b_id");--> statement-breakpoint
CREATE INDEX "partners_name_ix" ON "core"."partners" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "unit_issues_item_kind_ux" ON "core"."unit_issues" USING btree ("item_id","kind");--> statement-breakpoint
CREATE INDEX "change_log_record_ix" ON "audit"."change_log" USING btree ("table_name","record_id");--> statement-breakpoint
CREATE INDEX "change_log_actor_ix" ON "audit"."change_log" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "change_log_at_ix" ON "audit"."change_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "import_findings_run_ix" ON "core"."import_findings" USING btree ("run_id","ok");--> statement-breakpoint
CREATE INDEX "import_runs_started_ix" ON "core"."import_runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "legacy_changes_at_ix" ON "audit"."legacy_changes" USING btree ("at");--> statement-breakpoint
CREATE INDEX "legacy_changes_record_ix" ON "audit"."legacy_changes" USING btree ("entity","record_ref");