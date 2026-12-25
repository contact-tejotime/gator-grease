CREATE TYPE "public"."load_status" AS ENUM('open', 'disposed', 'closed');--> statement-breakpoint
CREATE TYPE "public"."manifest_clock" AS ENUM('disposal', 'removal');--> statement-breakpoint
CREATE TYPE "public"."manifest_status" AS ENUM('waiting_for_disposal', 'ready_to_send', 'sent');--> statement-breakpoint
CREATE TABLE "disposal_facilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"city" text,
	"state" text DEFAULT 'FL' NOT NULL,
	"zip" text,
	"county" text,
	"phone" text,
	"contact_name" text,
	"contact_email" text,
	"permit_number" text,
	"certified" boolean DEFAULT true NOT NULL,
	CONSTRAINT "disposal_facilities_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "disposal_facilities_company_key" UNIQUE("company_id")
);
--> statement-breakpoint
CREATE TABLE "disposal_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"load_id" uuid NOT NULL,
	"facility_id" uuid,
	"disposed_on" date,
	"taken_by" uuid,
	"operator_name" text,
	"gallons_received" integer,
	"ticket_number" text,
	"ticket_photo_file_id" uuid,
	"hauler_name" text,
	"hauler_signature_file_id" uuid,
	"hauler_signed_at" timestamp with time zone,
	"operator_signature_file_id" uuid,
	"operator_signed_at" timestamp with time zone,
	"note" text,
	"recorded_by" uuid,
	"recorded_at" timestamp with time zone,
	CONSTRAINT "disposal_reports_load_key" UNIQUE("load_id"),
	CONSTRAINT "disposal_reports_recorded_complete" CHECK ("disposal_reports"."recorded_at" is null or ("disposal_reports"."disposed_on" is not null and "disposal_reports"."gallons_received" is not null)),
	CONSTRAINT "disposal_reports_gallons_positive" CHECK ("disposal_reports"."gallons_received" is null or "disposal_reports"."gallons_received" >= 0)
);
--> statement-breakpoint
CREATE TABLE "load_pickups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"load_id" uuid NOT NULL,
	"job_id" uuid,
	"gallons" integer NOT NULL,
	"note" text,
	"added_by" uuid,
	CONSTRAINT "load_pickups_gallons_positive" CHECK ("load_pickups"."gallons" > 0)
);
--> statement-breakpoint
CREATE TABLE "manifest_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"state" text NOT NULL,
	"form" text NOT NULL,
	"days" integer NOT NULL,
	"counted_from" "manifest_clock" DEFAULT 'disposal' NOT NULL,
	"years_kept" integer NOT NULL,
	CONSTRAINT "manifest_rules_state_key" UNIQUE("company_id","state"),
	CONSTRAINT "manifest_rules_days_range" CHECK ("manifest_rules"."days" between 1 and 365),
	CONSTRAINT "manifest_rules_years_range" CHECK ("manifest_rules"."years_kept" between 1 and 30)
);
--> statement-breakpoint
CREATE TABLE "manifests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"job_id" uuid NOT NULL,
	"load_id" uuid,
	"removed_on" date NOT NULL,
	"open_for_business" boolean NOT NULL,
	"status" "manifest_status" DEFAULT 'waiting_for_disposal' NOT NULL,
	"due_on" date,
	"printed" jsonb,
	"sent_to_restaurant_at" timestamp with time zone,
	"sent_to_county_at" timestamp with time zone,
	"sent_to_city_at" timestamp with time zone,
	"sent_by" uuid,
	"sent_how" text,
	"pdf_file_id" uuid,
	CONSTRAINT "manifests_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "manifests_number_key" UNIQUE("company_id","number"),
	CONSTRAINT "manifests_job_key" UNIQUE("job_id"),
	CONSTRAINT "manifests_sent_when_sent" CHECK (("manifests"."status" = 'sent') = ("manifests"."printed" is not null))
);
--> statement-breakpoint
CREATE TABLE "truck_loads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"truck_id" uuid NOT NULL,
	"status" "load_status" DEFAULT 'open' NOT NULL,
	"opened_by" uuid,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"close_note" text,
	CONSTRAINT "truck_loads_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "truck_loads_number_key" UNIQUE("company_id","number"),
	CONSTRAINT "truck_loads_closed_when_closed" CHECK (("truck_loads"."status" = 'closed') = ("truck_loads"."closed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "disposal_facilities" ADD CONSTRAINT "disposal_facilities_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposal_reports" ADD CONSTRAINT "disposal_reports_load_fk" FOREIGN KEY ("company_id","load_id") REFERENCES "public"."truck_loads"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposal_reports" ADD CONSTRAINT "disposal_reports_facility_fk" FOREIGN KEY ("company_id","facility_id") REFERENCES "public"."disposal_facilities"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposal_reports" ADD CONSTRAINT "disposal_reports_taken_by_fk" FOREIGN KEY ("company_id","taken_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposal_reports" ADD CONSTRAINT "disposal_reports_recorded_by_fk" FOREIGN KEY ("company_id","recorded_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposal_reports" ADD CONSTRAINT "disposal_reports_ticket_photo_fk" FOREIGN KEY ("company_id","ticket_photo_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposal_reports" ADD CONSTRAINT "disposal_reports_hauler_signature_fk" FOREIGN KEY ("company_id","hauler_signature_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disposal_reports" ADD CONSTRAINT "disposal_reports_operator_signature_fk" FOREIGN KEY ("company_id","operator_signature_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_pickups" ADD CONSTRAINT "load_pickups_load_fk" FOREIGN KEY ("company_id","load_id") REFERENCES "public"."truck_loads"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_pickups" ADD CONSTRAINT "load_pickups_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_pickups" ADD CONSTRAINT "load_pickups_added_by_fk" FOREIGN KEY ("company_id","added_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manifest_rules" ADD CONSTRAINT "manifest_rules_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manifests" ADD CONSTRAINT "manifests_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manifests" ADD CONSTRAINT "manifests_load_fk" FOREIGN KEY ("company_id","load_id") REFERENCES "public"."truck_loads"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manifests" ADD CONSTRAINT "manifests_sent_by_fk" FOREIGN KEY ("company_id","sent_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manifests" ADD CONSTRAINT "manifests_pdf_fk" FOREIGN KEY ("company_id","pdf_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_loads" ADD CONSTRAINT "truck_loads_truck_fk" FOREIGN KEY ("company_id","truck_id") REFERENCES "public"."trucks"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_loads" ADD CONSTRAINT "truck_loads_opened_by_fk" FOREIGN KEY ("company_id","opened_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "truck_loads" ADD CONSTRAINT "truck_loads_closed_by_fk" FOREIGN KEY ("company_id","closed_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "load_pickups_load_idx" ON "load_pickups" USING btree ("load_id");--> statement-breakpoint
CREATE UNIQUE INDEX "load_pickups_job_key" ON "load_pickups" USING btree ("job_id") WHERE "load_pickups"."job_id" is not null;--> statement-breakpoint
CREATE INDEX "manifests_load_idx" ON "manifests" USING btree ("load_id");--> statement-breakpoint
CREATE INDEX "manifests_status_idx" ON "manifests" USING btree ("company_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "truck_loads_one_open_key" ON "truck_loads" USING btree ("truck_id") WHERE "truck_loads"."status" = 'open';--> statement-breakpoint
-- The manifest prints the trap condition, so the starter form's question for it becomes a system question.
UPDATE "form_questions" SET "key" = 'trap_condition', "system" = true
WHERE "text" = 'Unit condition and location by trap' AND "key" <> 'trap_condition'
  AND NOT EXISTS (
    SELECT 1 FROM "form_questions" "other"
    WHERE "other"."version_id" = "form_questions"."version_id" AND "other"."key" = 'trap_condition'
  );
