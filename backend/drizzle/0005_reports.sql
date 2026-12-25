CREATE TYPE "public"."answer_type" AS ENUM('date', 'text', 'long_text', 'number', 'number_total', 'single_choice', 'multiple_choice', 'photo', 'signature');--> statement-breakpoint
CREATE TYPE "public"."damage_stage" AS ENUM('before', 'after');--> statement-breakpoint
CREATE TYPE "public"."photo_source" AS ENUM('technician', 'office');--> statement-breakpoint
CREATE TYPE "public"."photo_stage" AS ENUM('before', 'after', 'work_area', 'other');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('in_progress', 'held', 'sent');--> statement-breakpoint
CREATE TYPE "public"."signature_role" AS ENUM('hauler', 'customer', 'operator');--> statement-breakpoint
CREATE TABLE "forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"badge" text NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "forms_company_id_id_key" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "damage_note_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"photo_id" uuid NOT NULL,
	CONSTRAINT "damage_note_photos_key" UNIQUE("note_id","photo_id")
);
--> statement-breakpoint
CREATE TABLE "damage_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"stage" "damage_stage" NOT NULL,
	"damage_seen" boolean NOT NULL,
	"description" text,
	"recorded_by" uuid,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "damage_notes_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "damage_notes_stage_key" UNIQUE("job_id","stage"),
	CONSTRAINT "damage_notes_seen_has_description" CHECK (not "damage_notes"."damage_seen" or "damage_notes"."description" is not null)
);
--> statement-breakpoint
CREATE TABLE "form_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"key" text NOT NULL,
	"text" text NOT NULL,
	"type" "answer_type" NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"help" text,
	"choices" text[] DEFAULT '{}' NOT NULL,
	"skip_if_key" text,
	"skip_if_value" text,
	"system" boolean DEFAULT false NOT NULL,
	CONSTRAINT "form_questions_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "form_questions_key_key" UNIQUE("version_id","key")
);
--> statement-breakpoint
CREATE TABLE "form_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"created_by" uuid,
	CONSTRAINT "form_versions_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "form_versions_number_key" UNIQUE("form_id","number")
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"question_id" uuid,
	"stage" "photo_stage" NOT NULL,
	"file_id" uuid NOT NULL,
	"caption" text,
	"taken_at" timestamp with time zone NOT NULL,
	"taken_by" uuid,
	"latitude" double precision,
	"longitude" double precision,
	"source" "photo_source" NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "photos_company_id_id_key" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "report_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"value" jsonb NOT NULL,
	"answered_by" uuid,
	"answered_at" timestamp with time zone NOT NULL,
	CONSTRAINT "report_answers_question_key" UNIQUE("report_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "service_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"status" "report_status" DEFAULT 'in_progress' NOT NULL,
	"total_gallons" integer,
	"gray_water_gallons" integer,
	"fog_gallons" integer,
	"result" text,
	"open_for_business" boolean,
	"started_by" uuid,
	"completed_by" uuid,
	"locked_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"pdf_file_id" uuid,
	CONSTRAINT "service_reports_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "service_reports_job_key" UNIQUE("job_id"),
	CONSTRAINT "service_reports_locked_when_held" CHECK (("service_reports"."status" = 'in_progress') = ("service_reports"."locked_at" is null))
);
--> statement-breakpoint
CREATE TABLE "signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"role" "signature_role" NOT NULL,
	"name" text NOT NULL,
	"file_id" uuid NOT NULL,
	"signed_by" uuid,
	"signed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "signatures_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "signatures_role_key" UNIQUE("job_id","role")
);
--> statement-breakpoint
ALTER TABLE "job_templates" ADD COLUMN "form_id" uuid;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "damage_note_photos" ADD CONSTRAINT "damage_note_photos_note_fk" FOREIGN KEY ("company_id","note_id") REFERENCES "public"."damage_notes"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "damage_note_photos" ADD CONSTRAINT "damage_note_photos_photo_fk" FOREIGN KEY ("company_id","photo_id") REFERENCES "public"."photos"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "damage_notes" ADD CONSTRAINT "damage_notes_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "damage_notes" ADD CONSTRAINT "damage_notes_recorded_by_fk" FOREIGN KEY ("company_id","recorded_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_questions" ADD CONSTRAINT "form_questions_version_fk" FOREIGN KEY ("company_id","version_id") REFERENCES "public"."form_versions"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_form_fk" FOREIGN KEY ("company_id","form_id") REFERENCES "public"."forms"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_created_by_fk" FOREIGN KEY ("company_id","created_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_question_fk" FOREIGN KEY ("company_id","question_id") REFERENCES "public"."form_questions"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_file_fk" FOREIGN KEY ("company_id","file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_taken_by_fk" FOREIGN KEY ("company_id","taken_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_answers" ADD CONSTRAINT "report_answers_report_fk" FOREIGN KEY ("company_id","report_id") REFERENCES "public"."service_reports"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_answers" ADD CONSTRAINT "report_answers_question_fk" FOREIGN KEY ("company_id","question_id") REFERENCES "public"."form_questions"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_answers" ADD CONSTRAINT "report_answers_answered_by_fk" FOREIGN KEY ("company_id","answered_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_version_fk" FOREIGN KEY ("company_id","version_id") REFERENCES "public"."form_versions"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_started_by_fk" FOREIGN KEY ("company_id","started_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_completed_by_fk" FOREIGN KEY ("company_id","completed_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_pdf_fk" FOREIGN KEY ("company_id","pdf_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_file_fk" FOREIGN KEY ("company_id","file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_signed_by_fk" FOREIGN KEY ("company_id","signed_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "forms_name_key" ON "forms" USING btree ("company_id",lower("name")) WHERE "forms"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "form_questions_version_idx" ON "form_questions" USING btree ("version_id","position");--> statement-breakpoint
CREATE INDEX "photos_job_idx" ON "photos" USING btree ("job_id","stage","position");--> statement-breakpoint
ALTER TABLE "job_templates" ADD CONSTRAINT "job_templates_form_fk" FOREIGN KEY ("company_id","form_id") REFERENCES "public"."forms"("company_id","id") ON DELETE no action ON UPDATE no action;