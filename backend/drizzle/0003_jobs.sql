CREATE TYPE "public"."diary_kind" AS ENUM('note', 'status', 'message', 'customer', 'file');--> statement-breakpoint
CREATE TYPE "public"."frequency" AS ENUM('weekly', 'every_2_weeks', 'monthly', 'every_2_months', 'every_3_months');--> statement-breakpoint
CREATE TYPE "public"."job_category" AS ENUM('standard', 'after_hours', 'emergency');--> statement-breakpoint
CREATE TYPE "public"."job_source" AS ENUM('quote', 'contract', 'office');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('draft', 'quote', 'work_order', 'in_progress', 'completed', 'unsuccessful', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."link_purpose" AS ENUM('quote', 'invoice', 'visit', 'times');--> statement-breakpoint
CREATE TYPE "public"."preferred_time" AS ENUM('mornings', 'afternoons', 'any');--> statement-breakpoint
CREATE TABLE "job_diary" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"kind" "diary_kind" NOT NULL,
	"author" text NOT NULL,
	"author_id" uuid,
	"text" text NOT NULL,
	"sequence" serial NOT NULL,
	"message_id" uuid,
	"file_id" uuid
);
--> statement-breakpoint
CREATE TABLE "job_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"price_item_id" uuid,
	"description" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "job_lines_quantity_positive" CHECK ("job_lines"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "job_template_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"price_item_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"instructions" text,
	"category" "job_category" DEFAULT 'standard' NOT NULL,
	"adds_cleaning_price" boolean DEFAULT true NOT NULL,
	"creates_manifest" boolean DEFAULT true NOT NULL,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "job_templates_company_id_id_key" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"customer_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"source" "job_source" DEFAULT 'office' NOT NULL,
	"category" "job_category" DEFAULT 'standard' NOT NULL,
	"status" "job_status" DEFAULT 'draft' NOT NULL,
	"description" text NOT NULL,
	"instructions" text,
	"frequency" "frequency",
	"po_number" text,
	"tax_rate_basis_points" integer DEFAULT 0 NOT NULL,
	"preferred_time" "preferred_time",
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"estimated_gallons" integer DEFAULT 0 NOT NULL,
	"closed_reason" text,
	"closed_at" timestamp with time zone,
	"created_by" uuid,
	CONSTRAINT "jobs_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "jobs_company_number_key" UNIQUE("company_id","number")
);
--> statement-breakpoint
CREATE TABLE "link_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"purpose" "link_purpose" NOT NULL,
	"record_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_list_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" text NOT NULL,
	"description" text NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"capacity_from" integer,
	"capacity_to" integer,
	"applies_to" "job_category"[] DEFAULT '{}' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "price_list_items_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "price_list_items_capacity_range" CHECK (("price_list_items"."capacity_from" is null and "price_list_items"."capacity_to" is null) or "price_list_items"."capacity_from" <= "price_list_items"."capacity_to")
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"sent_by" uuid,
	"accepted_at" timestamp with time zone,
	"accepted_name" text,
	"signed_file_id" uuid,
	CONSTRAINT "quotes_job_key" UNIQUE("job_id")
);
--> statement-breakpoint
CREATE TABLE "saved_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"page" text NOT NULL,
	"name" text NOT NULL,
	"query" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "disposal_cents_per_100_gallons" integer DEFAULT 1800 NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "attachment_file_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "job_diary" ADD CONSTRAINT "job_diary_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_diary" ADD CONSTRAINT "job_diary_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_diary" ADD CONSTRAINT "job_diary_author_fk" FOREIGN KEY ("company_id","author_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_diary" ADD CONSTRAINT "job_diary_file_fk" FOREIGN KEY ("company_id","file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_lines" ADD CONSTRAINT "job_lines_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_lines" ADD CONSTRAINT "job_lines_price_item_fk" FOREIGN KEY ("company_id","price_item_id") REFERENCES "public"."price_list_items"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_template_lines" ADD CONSTRAINT "job_template_lines_template_fk" FOREIGN KEY ("company_id","template_id") REFERENCES "public"."job_templates"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_template_lines" ADD CONSTRAINT "job_template_lines_price_item_fk" FOREIGN KEY ("company_id","price_item_id") REFERENCES "public"."price_list_items"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_templates" ADD CONSTRAINT "job_templates_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_location_fk" FOREIGN KEY ("company_id","location_id") REFERENCES "public"."locations"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_template_fk" FOREIGN KEY ("company_id","template_id") REFERENCES "public"."job_templates"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_created_by_fk" FOREIGN KEY ("company_id","created_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_tokens" ADD CONSTRAINT "link_tokens_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_sent_by_fk" FOREIGN KEY ("company_id","sent_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_signed_file_fk" FOREIGN KEY ("company_id","signed_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_diary_job_idx" ON "job_diary" USING btree ("job_id","created_at");--> statement-breakpoint
CREATE INDEX "job_lines_job_idx" ON "job_lines" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "job_template_lines_template_idx" ON "job_template_lines" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "jobs_company_status_idx" ON "jobs" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "jobs_customer_idx" ON "jobs" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "jobs_location_idx" ON "jobs" USING btree ("location_id");--> statement-breakpoint
CREATE UNIQUE INDEX "link_tokens_token_hash_key" ON "link_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "link_tokens_record_idx" ON "link_tokens" USING btree ("record_id");--> statement-breakpoint
CREATE UNIQUE INDEX "price_list_items_code_key" ON "price_list_items" USING btree ("company_id",lower("code")) WHERE "price_list_items"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "saved_views_user_idx" ON "saved_views" USING btree ("user_id");