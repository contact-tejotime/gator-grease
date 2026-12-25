CREATE TYPE "public"."service_request_status" AS ENUM('new', 'converted', 'closed');--> statement-breakpoint
ALTER TYPE "public"."auth_token_purpose" ADD VALUE 'view_as';--> statement-breakpoint
CREATE TABLE "service_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"note" text NOT NULL,
	"preferred_time" "preferred_time",
	"urgent" boolean DEFAULT false NOT NULL,
	"status" "service_request_status" DEFAULT 'new' NOT NULL,
	"job_id" uuid,
	"requested_by" uuid,
	"handled_at" timestamp with time zone,
	"handled_by" uuid,
	"closed_reason" text,
	CONSTRAINT "service_requests_job_when_converted" CHECK (("service_requests"."status" = 'converted') = ("service_requests"."job_id" is not null)),
	CONSTRAINT "service_requests_handled_when_done" CHECK (("service_requests"."status" = 'new') = ("service_requests"."handled_at" is null)),
	CONSTRAINT "service_requests_reason_when_closed" CHECK (("service_requests"."status" = 'closed') = ("service_requests"."closed_reason" is not null))
);
--> statement-breakpoint
ALTER TABLE "auth_tokens" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "view_as_customer_id" uuid;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_location_fk" FOREIGN KEY ("company_id","location_id") REFERENCES "public"."locations"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_job_fk" FOREIGN KEY ("company_id","job_id") REFERENCES "public"."jobs"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_requested_by_fk" FOREIGN KEY ("company_id","requested_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_handled_by_fk" FOREIGN KEY ("company_id","handled_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "service_requests_company_status_idx" ON "service_requests" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "service_requests_customer_idx" ON "service_requests" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_view_as_customer_fk" FOREIGN KEY ("company_id","view_as_customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_customer_for_view_as" CHECK (("auth_tokens"."purpose"::text = 'view_as') = ("auth_tokens"."customer_id" is not null));--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_view_as_on_user_site" CHECK ("sessions"."view_as_customer_id" is null or "sessions"."site" = 'user');