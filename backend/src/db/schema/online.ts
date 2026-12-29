import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { identity, moment } from "./columns.ts";
import { customers } from "./customers.ts";
import { invoices, paymentMethod, payments } from "./invoices.ts";

/*
 * Online payment through Stripe. Card and account numbers stay at Stripe:
 * here are only its reference numbers and what a receipt may show.
 */

/** checkout: the customer pays on Stripe's page. saved_card: charged by itself. */
export const onlinePaymentKind = pgEnum("online_payment_kind", [
  "checkout",
  "saved_card",
]);

/**
 * open: the customer has not paid yet. processing: the money is on its way,
 * days for a bank. paid, failed and expired are the ends.
 */
export const onlinePaymentStatus = pgEnum("online_payment_status", [
  "open",
  "processing",
  "paid",
  "failed",
  "expired",
]);

/** The customer's bank asks for the money back. lost: it is gone for good. */
export const disputeStatus = pgEnum("dispute_status", ["open", "won", "lost"]);

/** One row for each try to pay an invoice online. */
export const onlinePayments = pgTable(
  "online_payments",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    kind: onlinePaymentKind("kind").notNull(),
    status: onlinePaymentStatus("status").notNull(),
    /** False for test money. */
    live: boolean("live").notNull(),
    /** What was asked, and once it is paid, what came in. */
    amountCents: integer("amount_cents").notNull(),
    /** Known once the customer has chosen on Stripe's page. */
    method: paymentMethod("method"),
    /** "Visa ending 4242" */
    label: text("label"),
    /** The words the customer agreed to when the card is to be saved. */
    saveCardText: text("save_card_text"),
    /** Stripe's page: its number, its address and when it closes. */
    sessionId: text("session_id"),
    url: text("url"),
    expiresAt: moment("expires_at"),
    /** Stripe's number of the payment itself. */
    intentId: text("intent_id"),
    /** What was recorded on the invoice. Empty when none of it fitted. */
    paymentId: uuid("payment_id"),
    /** The sum of its refunds that did not fail. */
    refundedCents: integer("refunded_cents").notNull().default(0),
    dispute: disputeStatus("dispute"),
    /** Taken back by the customer's bank. Zero unless the dispute is lost. */
    disputedCents: integer("disputed_cents").notNull().default(0),
    /** Why it failed, in words. */
    reason: text("reason"),
    /** What the office must look at. Empty again once it is done. */
    problem: text("problem"),
    /** When to ask Stripe again, in case its message got lost. */
    nextCheckAt: moment("next_check_at"),
  },
  (table) => [
    foreignKey({
      name: "online_payments_invoice_fk",
      columns: [table.companyId, table.invoiceId],
      foreignColumns: [invoices.companyId, invoices.id],
    }),
    foreignKey({
      name: "online_payments_payment_fk",
      columns: [table.companyId, table.paymentId],
      foreignColumns: [payments.companyId, payments.id],
    }),
    unique("online_payments_company_id_id_key").on(table.companyId, table.id),
    unique("online_payments_session_key").on(table.sessionId),
    unique("online_payments_intent_key").on(table.intentId),
    unique("online_payments_payment_key").on(table.paymentId),
    index("online_payments_invoice_idx").on(table.invoiceId),
    index("online_payments_next_check_idx")
      .on(table.nextCheckAt)
      .where(sql`${table.nextCheckAt} is not null`),
    index("online_payments_problem_idx")
      .on(table.companyId)
      .where(sql`${table.problem} is not null`),
    check("online_payments_amount_positive", sql`${table.amountCents} > 0`),
    check(
      "online_payments_given_back_range",
      sql`${table.refundedCents} >= 0 and ${table.disputedCents} >= 0`,
    ),
  ],
);

/**
 * asked: sent to Stripe, no answer yet. pending: on its way to the customer.
 * done and failed are the ends.
 */
export const onlineRefundStatus = pgEnum("online_refund_status", [
  "asked",
  "pending",
  "done",
  "failed",
]);

/** Money given back to the customer, from here or on Stripe's own site. */
export const onlineRefunds = pgTable(
  "online_refunds",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    onlinePaymentId: uuid("online_payment_id").notNull(),
    status: onlineRefundStatus("status").notNull(),
    amountCents: integer("amount_cents").notNull(),
    /** Why the office gave it back. Empty when it was made on Stripe's site. */
    reason: text("reason"),
    madeBy: uuid("made_by"),
    /** Stripe's number of the refund. */
    refundId: text("refund_id"),
  },
  (table) => [
    foreignKey({
      name: "online_refunds_payment_fk",
      columns: [table.companyId, table.onlinePaymentId],
      foreignColumns: [onlinePayments.companyId, onlinePayments.id],
    }),
    foreignKey({
      name: "online_refunds_made_by_fk",
      columns: [table.companyId, table.madeBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("online_refunds_refund_key").on(table.refundId),
    index("online_refunds_payment_idx").on(table.onlinePaymentId),
    check("online_refunds_amount_positive", sql`${table.amountCents} > 0`),
  ],
);

/** The card a customer agreed to have charged after each visit. */
export const savedCards = pgTable(
  "saved_cards",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    /** False for a test card. */
    live: boolean("live").notNull(),
    /** Stripe's numbers of the customer and the card. */
    stripeCustomerId: text("stripe_customer_id").notNull(),
    stripeCardId: text("stripe_card_id").notNull(),
    /** "Visa ending 4242" */
    label: text("label").notNull(),
    expiryMonth: integer("expiry_month"),
    expiryYear: integer("expiry_year"),
    /** The words the customer agreed to, and when. The card networks ask for it. */
    agreedText: text("agreed_text").notNull(),
    agreedAt: moment("agreed_at").notNull(),
    removedAt: moment("removed_at"),
    /** Empty when the customer replaced it with another card. */
    removedBy: uuid("removed_by"),
  },
  (table) => [
    foreignKey({
      name: "saved_cards_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    foreignKey({
      name: "saved_cards_removed_by_fk",
      columns: [table.companyId, table.removedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    uniqueIndex("saved_cards_one_key")
      .on(table.customerId, table.live)
      .where(sql`${table.removedAt} is null`),
  ],
);
