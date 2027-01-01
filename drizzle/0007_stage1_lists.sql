CREATE TABLE "core"."cash_account_companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cash_account_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "core"."cash_entry_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"direction" text NOT NULL,
	"places" text[] NOT NULL,
	"needs_comment" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "cash_entry_types_code_unique" UNIQUE("code"),
	CONSTRAINT "cash_entry_types_direction_ck" CHECK ("core"."cash_entry_types"."direction" in ('expense','income')),
	CONSTRAINT "cash_entry_types_places_ck" CHECK (cardinality("core"."cash_entry_types"."places") > 0 and "core"."cash_entry_types"."places" <@ array['project','workshop','overhead'])
);
--> statement-breakpoint
CREATE TABLE "core"."cost_centres" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "cost_centres_kind_ck" CHECK ("core"."cost_centres"."kind" in ('workshop','office','transport','management','other'))
);
--> statement-breakpoint
ALTER TABLE "core"."items" ADD COLUMN "ikpu" text;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "head_user_id" uuid;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "manager_name" text;--> statement-breakpoint
ALTER TABLE "core"."projects" ADD COLUMN "site_address" text;--> statement-breakpoint
ALTER TABLE "core"."cash_account_companies" ADD CONSTRAINT "cash_account_companies_cash_account_id_cash_accounts_id_fk" FOREIGN KEY ("cash_account_id") REFERENCES "core"."cash_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cash_account_companies" ADD CONSTRAINT "cash_account_companies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."cost_centres" ADD CONSTRAINT "cost_centres_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "core"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_account_companies_ux" ON "core"."cash_account_companies" USING btree ("cash_account_id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cost_centres_company_code_ux" ON "core"."cost_centres" USING btree ("company_id","code");--> statement-breakpoint
ALTER TABLE "core"."projects" ADD CONSTRAINT "projects_head_user_id_users_id_fk" FOREIGN KEY ("head_user_id") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."items" ADD CONSTRAINT "items_ikpu_ck" CHECK ("core"."items"."ikpu" is null or "core"."items"."ikpu" ~ '^[0-9]{17}$');--> statement-breakpoint
ALTER TABLE "core"."projects" ADD CONSTRAINT "projects_kind_ck" CHECK ("core"."projects"."kind" is null or "core"."projects"."kind" in ('installation','production','both'));