CREATE TABLE "core"."data_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"page" text NOT NULL,
	"filters" jsonb NOT NULL,
	"format" text NOT NULL,
	"row_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "data_exports_format_ck" CHECK ("core"."data_exports"."format" in ('xlsx','csv'))
);
--> statement-breakpoint
CREATE TABLE "core"."import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"rows" jsonb NOT NULL,
	"status" text DEFAULT 'preview' NOT NULL,
	"result" jsonb,
	"created_by" uuid NOT NULL,
	"applied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "import_batches_kind_ck" CHECK ("core"."import_batches"."kind" in ('partners','items','projects')),
	CONSTRAINT "import_batches_status_ck" CHECK ("core"."import_batches"."status" in ('preview','applied','discarded'))
);
--> statement-breakpoint
ALTER TABLE "core"."data_exports" ADD CONSTRAINT "data_exports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."import_batches" ADD CONSTRAINT "import_batches_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_exports_user_ix" ON "core"."data_exports" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "import_batches_kind_ix" ON "core"."import_batches" USING btree ("kind","created_at");