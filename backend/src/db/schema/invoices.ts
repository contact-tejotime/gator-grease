import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { files, users } from "./auth.ts";
import { identity, moment } from "./columns.ts";
import { customers, locations } from "./customers.ts";
import { jobs } from "./jobs.ts";

/*
 * Module 7: invoices, the jobs and lines on them, and the payments recorded
 * against them. Paid, part paid and overdue are worked out from the
 * payments and the due date, never stored.
 */

/**
 * draft: being made, the customer has not seen it. sent: issued to the
 * customer, by email, by text or by a payment on site. void: cancelled.
 */
export const invoiceStatus = pgEnum("invoice_status", [
  "draft",
  "sent",
  "void",
]);

export const invoices = pgTable(
  "invoices",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    /** INV-0116 is 116. */
    number: integer("number").notNull(),
    customerId: uuid("customer_id").notNull(),
    /** The restaurant of a per-visit invoice. Empty on a combined invoice. */
    locationId: uuid("location_id"),
    status: invoiceStatus("status").notNull().default("draft"),
    /** Hundredths of a percent, copied so an old invoice keeps its tax. */
    taxRateBasisPoints: integer("tax_rate_basis_points").notNull().default(0),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    /** Days to pay, copied from the customer when issued. Empty: on receipt. */
    termsDays: integer("terms_days"),
    issuedOn: date("issued_on", { mode: "string" }),
    dueOn: date("due_on", { mode: "string" }),
    /** The last time it went to the customer by email or text. */
    sentAt: moment("sent_at"),
    sentBy: uuid("sent_by"),
    /**
     * "Take payment" on the technician's phone: the invoice waits until the
     * payment is recorded or skipped, or this moment passes.
     */
    heldUntil: moment("held_until"),
    /** Printed on the invoice. */
    note: text("note"),
    voidedAt: moment("voided_at"),
    voidedBy: uuid("voided_by"),
    voidReason: text("void_reason"),
    /** The PDF as it was last sent, attached to the email. */
    pdfFileId: uuid("pdf_file_id"),
    createdBy: uuid("created_by"),
  },
  (table) => [
    foreignKey({
      name: "invoices_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    foreignKey({
      name: "invoices_location_fk",
      columns: [table.companyId, table.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    foreignKey({
      name: "invoices_sent_by_fk",
      columns: [table.companyId, table.sentBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "invoices_voided_by_fk",
      columns: [table.companyId, table.voidedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "invoices_pdf_fk",
      columns: [table.companyId, table.pdfFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: "invoices_created_by_fk",
      columns: [table.companyId, table.createdBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("invoices_company_id_id_key").on(table.companyId, table.id),
    unique("invoices_number_key").on(table.companyId, table.number),
    index("invoices_customer_idx").on(table.customerId),
    index("invoices_company_status_idx").on(table.companyId, table.status),
    check(
      "invoices_void_when_voided",
      sql`(${table.status} = 'void') = (${table.voidedAt} is not null)`,
    ),
    check(
      "invoices_issued_when_sent",
      sql`${table.status} = 'draft' or ${table.issuedOn} is not null`,
    ),
    check(
      "invoices_totals_add_up",
      sql`${table.totalCents} = ${table.subtotalCents} + ${table.taxCents} and ${table.taxCents} >= 0`,
    ),
  ],
);

/** The jobs an invoice covers. One job is on one invoice at a time. */
export const invoiceJobs = pgTable(
  "invoice_jobs",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    jobId: uuid("job_id").notNull(),
    /** False once the invoice is void: the job can be invoiced again. */
    live: boolean("live").notNull().default(true),
  },
  (table) => [
    foreignKey({
      name: "invoice_jobs_invoice_fk",
      columns: [table.companyId, table.invoiceId],
      foreignColumns: [invoices.companyId, invoices.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoice_jobs_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }),
    unique("invoice_jobs_invoice_job_key").on(table.invoiceId, table.jobId),
    uniqueIndex("invoice_jobs_one_live_key")
      .on(table.jobId)
      .where(sql`${table.live}`),
  ],
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    /** The job the line came from. Empty for a line the office typed. */
    jobId: uuid("job_id"),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull().default(1),
    /** Below zero for a discount. */
    unitPriceCents: integer("unit_price_cents").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    foreignKey({
      name: "invoice_lines_invoice_fk",
      columns: [table.companyId, table.invoiceId],
      foreignColumns: [invoices.companyId, invoices.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoice_lines_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }),
    index("invoice_lines_invoice_idx").on(table.invoiceId, table.position),
    check("invoice_lines_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

/**
 * With the channel "online", card and bank transfer were paid through Stripe.
 * On the other channels they were taken outside this system and typed in.
 */
export const paymentMethod = pgEnum("payment_method", [
  "cash",
  "check",
  "bank_transfer",
  "card",
]);

export const paymentChannel = pgEnum("payment_channel", [
  "office",
  "on_site",
  "online",
]);

export const payments = pgTable(
  "payments",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    method: paymentMethod("method").notNull(),
    channel: paymentChannel("channel").notNull(),
    /** Check number or transfer reference. */
    reference: text("reference"),
    note: text("note"),
    takenBy: uuid("taken_by"),
    paidAt: moment("paid_at").notNull(),
    /** Keeps payments of the same moment in the order they were recorded. */
    sequence: serial("sequence").notNull(),
    /** Who handled an online payment, "stripe", and its number there. */
    provider: text("provider"),
    providerReference: text("provider_reference"),
  },
  (table) => [
    foreignKey({
      name: "payments_invoice_fk",
      columns: [table.companyId, table.invoiceId],
      foreignColumns: [invoices.companyId, invoices.id],
    }),
    foreignKey({
      name: "payments_taken_by_fk",
      columns: [table.companyId, table.takenBy],
      foreignColumns: [users.companyId, users.id],
    }),
    index("payments_invoice_idx").on(table.invoiceId),
    unique("payments_company_id_id_key").on(table.companyId, table.id),
    // One payment at the provider is one payment here, however often it is told.
    uniqueIndex("payments_provider_reference_key")
      .on(table.provider, table.providerReference)
      .where(sql`${table.providerReference} is not null`),
    index("payments_company_paid_idx").on(table.companyId, table.paidAt),
    check("payments_amount_positive", sql`${table.amountCents} > 0`),
  ],
);
