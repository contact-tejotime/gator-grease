CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
CREATE TYPE "public"."contract_booking" AS ENUM('fixed_date', 'flexible');--> statement-breakpoint
CREATE TYPE "public"."booking_kind" AS ENUM('visit', 'disposal_run', 'survey');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('scheduled', 'on_my_way', 'on_site', 'done', 'handed_back', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."hand_back_outcome" AS ENUM('rescheduled', 'reassigned');--> statement-breakpoint
CREATE TYPE "public"."hand_back_reason" AS ENUM('truck_full', 'running_late', 'no_site_access', 'equipment_problem', 'not_available', 'other');--> statement-breakpoint
CREATE TYPE "public"."offer_status" AS ENUM('offered', 'chosen', 'declined');--> statement-breakpoint
CREATE TABLE "contract_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"price_item_id" uuid,
	"description" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "contract_lines_quantity_positive" CHECK ("contract_lines"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"frequency" "frequency" NOT NULL,
	"booking" "contract_booking" DEFAULT 'flexible' NOT NULL,
	"starts_on" date NOT NULL,
	"next_visit_on" date NOT NULL,
	"renews_on" date NOT NULL,
	"ends_on" date,
	"yearly_increase_percent" integer DEFAULT 0 NOT NULL,
	"signed_on" date,
	"agreement_file_id" uuid,
	"visit_time" text DEFAULT '08:00' NOT NULL,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"technician_id" uuid,
	"category" "job_category" DEFAULT 'standard' NOT NULL,
	"cancel_requested_at" timestamp with time zone,
	"cancel_note" text,
	"ended_at" timestamp with time zone,
	"ended_reason" text,
	"notes" text,
	"created_by" uuid,
	CONSTRAINT "contracts_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "contracts_increase_range" CHECK ("contracts"."yearly_increase_percent" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "queues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "queues_company_id_id_key" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid,
	"kind" "booking_kind" DEFAULT 'visit' NOT NULL,
	"technician_id" uuid NOT NULL,
	"truck_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "booking_status" DEFAULT 'scheduled' NOT NULL,
	"estimated_gallons" integer DEFAULT 0 NOT NULL,
	"arrives_at" timestamp with time zone,
	"on_my_way_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"reminder_sent_at" timestamp with time zone,
	"note" text,
	"created_by" uuid,
	CONSTRAINT "bookings_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "bookings_ends_after_start" CHECK ("bookings"."ends_at" > "bookings"."starts_at"),
	CONSTRAINT "bookings_visit_has_job" CHECK (("bookings"."kind" = 'visit') = ("bookings"."job_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "closed_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"date" date NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "closed_days_date_key" UNIQUE("company_id","date")
);
--> statement-breakpoint
CREATE TABLE "hand_backs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"technician_id" uuid NOT NULL,
	"reason" "hand_back_reason" NOT NULL,
	"note" text,
	"outcome" "hand_back_outcome",
	"decided_by" uuid,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "time_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"technician_id" uuid NOT NULL,
	"truck_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "offer_status" DEFAULT 'offered' NOT NULL,
	"chosen_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "trucks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"tank_gallons" integer[] NOT NULL,
	"default_driver_id" uuid,
	"archived_at" timestamp with time zone,
	CONSTRAINT "trucks_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "trucks_tanks_range" CHECK (cardinality("trucks"."tank_gallons") between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "contract_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "queue_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "hold_until" date;--> statement-breakpoint
ALTER TABLE "contract_lines" ADD CONSTRAINT "contract_lines_contract_fk" FOREIGN KEY ("company_id","contract_id") REFERENCES "public"."contracts"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_lines" ADD CONSTRAINT "contract_lines_price_item_fk" FOREIGN KEY ("company_id","price_item_id") REFERENCES "public"."price_list_items"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_location_fk" FOREIGN KEY ("company_id","location_id") REFERENCES "public"."locations"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_template_fk" FOREIGN KEY ("company_id","template_id") REFERENCES "public"."job_templates"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_technician_fk" FOREIGN KEY ("company_id","technician_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_agreement_fk" FOREIGN KEY ("company_id","agreement_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_created_by_fk" FOREIGN KEY ("company_id","created_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queues" ADD CONSTRAINT "queues_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_technician_fk" FOREIGN KEY ("company_id","technician_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_truck_fk" FOREIGN KEY ("company_id","truck_id") REFERENCES "public"."trucks"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_created_by_fk" FOREIGN KEY ("company_id","created_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closed_days" ADD CONSTRAINT "closed_days_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_backs" ADD CONSTRAINT "hand_backs_booking_fk" FOREIGN KEY ("company_id","booking_id") REFERENCES "public"."bookings"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_backs" ADD CONSTRAINT "hand_backs_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_backs" ADD CONSTRAINT "hand_backs_technician_fk" FOREIGN KEY ("company_id","technician_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_backs" ADD CONSTRAINT "hand_backs_decided_by_fk" FOREIGN KEY ("company_id","decided_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_offers" ADD CONSTRAINT "time_offers_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_offers" ADD CONSTRAINT "time_offers_technician_fk" FOREIGN KEY ("company_id","technician_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_offers" ADD CONSTRAINT "time_offers_truck_fk" FOREIGN KEY ("company_id","truck_id") REFERENCES "public"."trucks"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trucks" ADD CONSTRAINT "trucks_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trucks" ADD CONSTRAINT "trucks_default_driver_fk" FOREIGN KEY ("company_id","default_driver_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contract_lines_contract_idx" ON "contract_lines" USING btree ("contract_id");--> statement-breakpoint
CREATE INDEX "contracts_location_idx" ON "contracts" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "contracts_company_next_idx" ON "contracts" USING btree ("company_id","next_visit_on");--> statement-breakpoint
CREATE UNIQUE INDEX "queues_name_key" ON "queues" USING btree ("company_id",lower("name")) WHERE "queues"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "bookings_company_starts_idx" ON "bookings" USING btree ("company_id","starts_at");--> statement-breakpoint
CREATE INDEX "bookings_technician_idx" ON "bookings" USING btree ("technician_id","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_one_live_per_job_key" ON "bookings" USING btree ("job_id") WHERE "bookings"."status" in ('scheduled', 'on_my_way', 'on_site', 'handed_back');--> statement-breakpoint
CREATE INDEX "hand_backs_job_idx" ON "hand_backs" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "time_offers_job_idx" ON "time_offers" USING btree ("job_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trucks_name_key" ON "trucks" USING btree ("company_id",lower("name")) WHERE "trucks"."archived_at" is null;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_contract_fk" FOREIGN KEY ("company_id","contract_id") REFERENCES "public"."contracts"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_queue_fk" FOREIGN KEY ("company_id","queue_id") REFERENCES "public"."queues"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_contract_idx" ON "jobs" USING btree ("contract_id");--> statement-breakpoint
-- One technician never has two live bookings at the same time. Drizzle has no
-- way to say this, so it is written here by hand.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_technician_no_overlap" EXCLUDE USING gist ("technician_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&) WHERE ("status" IN ('scheduled', 'on_my_way', 'on_site'));
