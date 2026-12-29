CREATE TYPE "public"."dispute_status" AS ENUM('open', 'won', 'lost');--> statement-breakpoint
CREATE TYPE "public"."online_payment_kind" AS ENUM('checkout', 'saved_card');--> statement-breakpoint
CREATE TYPE "public"."online_payment_status" AS ENUM('open', 'processing', 'paid', 'failed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."online_refund_status" AS ENUM('asked', 'pending', 'done', 'failed');--> statement-breakpoint
ALTER TYPE "public"."payment_channel" ADD VALUE 'online';--> statement-breakpoint
-- Moved up by hand: online_payments points at it.
ALTER TABLE "payments" ADD CONSTRAINT "payments_company_id_id_key" UNIQUE("company_id","id");--> statement-breakpoint
CREATE TABLE "online_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"kind" "online_payment_kind" NOT NULL,
	"status" "online_payment_status" NOT NULL,
	"live" boolean NOT NULL,
	"amount_cents" integer NOT NULL,
	"method" "payment_method",
	"label" text,
	"save_card_text" text,
	"session_id" text,
	"url" text,
	"expires_at" timestamp with time zone,
	"intent_id" text,
	"payment_id" uuid,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"dispute" "dispute_status",
	"disputed_cents" integer DEFAULT 0 NOT NULL,
	"reason" text,
	"problem" text,
	"next_check_at" timestamp with time zone,
	CONSTRAINT "online_payments_company_id_id_key" UNIQUE("company_id","id"),
	CONSTRAINT "online_payments_session_key" UNIQUE("session_id"),
	CONSTRAINT "online_payments_intent_key" UNIQUE("intent_id"),
	CONSTRAINT "online_payments_payment_key" UNIQUE("payment_id"),
	CONSTRAINT "online_payments_amount_positive" CHECK ("online_payments"."amount_cents" > 0),
	CONSTRAINT "online_payments_given_back_range" CHECK ("online_payments"."refunded_cents" >= 0 and "online_payments"."disputed_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "online_refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"online_payment_id" uuid NOT NULL,
	"status" "online_refund_status" NOT NULL,
	"amount_cents" integer NOT NULL,
	"reason" text,
	"made_by" uuid,
	"refund_id" text,
	CONSTRAINT "online_refunds_refund_key" UNIQUE("refund_id"),
	CONSTRAINT "online_refunds_amount_positive" CHECK ("online_refunds"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "saved_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"company_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"live" boolean NOT NULL,
	"stripe_customer_id" text NOT NULL,
	"stripe_card_id" text NOT NULL,
	"label" text NOT NULL,
	"expiry_month" integer,
	"expiry_year" integer,
	"agreed_text" text NOT NULL,
	"agreed_at" timestamp with time zone NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "charge_saved_cards" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "online_payments" ADD CONSTRAINT "online_payments_invoice_fk" FOREIGN KEY ("company_id","invoice_id") REFERENCES "public"."invoices"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_payments" ADD CONSTRAINT "online_payments_payment_fk" FOREIGN KEY ("company_id","payment_id") REFERENCES "public"."payments"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_refunds" ADD CONSTRAINT "online_refunds_payment_fk" FOREIGN KEY ("company_id","online_payment_id") REFERENCES "public"."online_payments"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_refunds" ADD CONSTRAINT "online_refunds_made_by_fk" FOREIGN KEY ("company_id","made_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_cards" ADD CONSTRAINT "saved_cards_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_cards" ADD CONSTRAINT "saved_cards_removed_by_fk" FOREIGN KEY ("company_id","removed_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "online_payments_invoice_idx" ON "online_payments" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "online_payments_next_check_idx" ON "online_payments" USING btree ("next_check_at") WHERE "online_payments"."next_check_at" is not null;--> statement-breakpoint
CREATE INDEX "online_payments_problem_idx" ON "online_payments" USING btree ("company_id") WHERE "online_payments"."problem" is not null;--> statement-breakpoint
CREATE INDEX "online_refunds_payment_idx" ON "online_refunds" USING btree ("online_payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "saved_cards_one_key" ON "saved_cards" USING btree ("customer_id","live") WHERE "saved_cards"."removed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_reference_key" ON "payments" USING btree ("provider","provider_reference") WHERE "payments"."provider_reference" is not null;