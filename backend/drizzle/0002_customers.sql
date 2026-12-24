CREATE TYPE "public"."authority_kind" AS ENUM('county', 'city');--> statement-breakpoint
CREATE TYPE "public"."invoice_mode" AS ENUM('per_visit', 'combined');--> statement-breakpoint
CREATE TYPE "public"."trap_kind" AS ENUM('inside_trap', 'outside_interceptor');--> statement-breakpoint
CREATE TABLE "authorities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"kind" "authority_kind" NOT NULL,
	"name" text NOT NULL,
	"state" text DEFAULT 'FL' NOT NULL,
	"manifest_email" text
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"billing_name" text,
	"billing_phone" text,
	"billing_address" text,
	"billing_city" text,
	"billing_state" text,
	"billing_zip" text,
	"documents_email" text,
	"terms_days" integer DEFAULT 7,
	"invoice_mode" "invoice_mode" DEFAULT 'per_visit' NOT NULL,
	"notes" text,
	"archived_at" timestamp with time zone,
	CONSTRAINT "customers_company_id_id_key" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"city" text NOT NULL,
	"state" text DEFAULT 'FL' NOT NULL,
	"zip" text,
	"county" text NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"contact_name" text,
	"contact_role" text,
	"contact_phone" text,
	"contact_email" text,
	"manager_name" text,
	"manager_phone" text,
	"access_notes" text,
	"business_hours" text,
	"documents_copy_email" text,
	"archived_at" timestamp with time zone,
	CONSTRAINT "locations_company_id_id_key" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "traps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"kind" "trap_kind" NOT NULL,
	"capacity_gallons" integer NOT NULL,
	"capacity_estimated" boolean DEFAULT false NOT NULL,
	"position" text,
	"photo_file_id" uuid,
	"archived_at" timestamp with time zone,
	CONSTRAINT "traps_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "traps_number_range" CHECK ("traps"."number" between 1 and 8),
	CONSTRAINT "traps_capacity_positive" CHECK ("traps"."capacity_gallons" > 0)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "authorities" ADD CONSTRAINT "authorities_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traps" ADD CONSTRAINT "traps_location_fk" FOREIGN KEY ("company_id","location_id") REFERENCES "public"."locations"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traps" ADD CONSTRAINT "traps_photo_fk" FOREIGN KEY ("company_id","photo_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "authorities_name_key" ON "authorities" USING btree ("company_id","kind","state",lower("name"));--> statement-breakpoint
CREATE INDEX "customers_company_name_idx" ON "customers" USING btree ("company_id","name");--> statement-breakpoint
CREATE INDEX "locations_customer_idx" ON "locations" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "traps_location_number_key" ON "traps" USING btree ("location_id","number") WHERE "traps"."archived_at" is null;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_customer_idx" ON "users" USING btree ("customer_id");