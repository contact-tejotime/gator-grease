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
import { companies, files, messages, users } from "./auth.ts";
import { identity, moment } from "./columns.ts";
import { customers, locations } from "./customers.ts";

/*
 * Module 3: prices, job templates, jobs, quotes, private links, the diary.
 * Module 4 adds queues and contracts here, because a job points at them, and
 * module 5 adds forms, because a job template points at one.
 */

export const jobCategory = pgEnum("job_category", [
  "standard",
  "after_hours",
  "emergency",
]);

export const frequency = pgEnum("frequency", [
  "weekly",
  "every_2_weeks",
  "monthly",
  "every_2_months",
  "every_3_months",
]);

export const priceListItems = pgTable(
  "price_list_items",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    /** Short code the office types: "100" or "$50 Off". */
    code: text("code").notNull(),
    description: text("description").notNull(),
    /** Negative for a discount. */
    unitPriceCents: integer("unit_price_cents").notNull(),
    /** Trap sizes this price covers, when it is a cleaning price. */
    capacityFrom: integer("capacity_from"),
    capacityTo: integer("capacity_to"),
    /** Job categories that add this line by themselves. */
    appliesTo: jobCategory("applies_to")
      .array()
      .notNull()
      .default(sql`'{}'`),
    position: integer("position").notNull().default(0),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    unique("price_list_items_company_id_id_key").on(table.companyId, table.id),
    uniqueIndex("price_list_items_code_key")
      .on(table.companyId, sql`lower(${table.code})`)
      .where(sql`${table.archivedAt} is null`),
    check(
      "price_list_items_capacity_range",
      sql`(${table.capacityFrom} is null and ${table.capacityTo} is null) or ${table.capacityFrom} <= ${table.capacityTo}`,
    ),
  ],
);

/** A form an admin builds: its name and badge stay, the questions live in versions. */
export const forms = pgTable(
  "forms",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    /** Shown on jobs that need this form: "Service report". */
    badge: text("badge").notNull(),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    unique("forms_company_id_id_key").on(table.companyId, table.id),
    uniqueIndex("forms_name_key")
      .on(table.companyId, sql`lower(${table.name})`)
      .where(sql`${table.archivedAt} is null`),
  ],
);

/** What a new job starts from. */
export const jobTemplates = pgTable(
  "job_templates",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    /** Fills in the description of the job. */
    description: text("description").notNull(),
    /** For the technician. */
    instructions: text("instructions"),
    category: jobCategory("category").notNull().default("standard"),
    /** Adds the cleaning price for the size of the traps. */
    addsCleaningPrice: boolean("adds_cleaning_price").notNull().default(true),
    createsManifest: boolean("creates_manifest").notNull().default(true),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    /** The service report the technician fills in. Empty: no report. */
    formId: uuid("form_id"),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    foreignKey({
      name: "job_templates_form_fk",
      columns: [table.companyId, table.formId],
      foreignColumns: [forms.companyId, forms.id],
    }),
    unique("job_templates_company_id_id_key").on(table.companyId, table.id),
  ],
);

/** Price lines every job of a template starts with, besides the cleaning. */
export const jobTemplateLines = pgTable(
  "job_template_lines",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    templateId: uuid("template_id").notNull(),
    priceItemId: uuid("price_item_id").notNull(),
    quantity: integer("quantity").notNull().default(1),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    foreignKey({
      name: "job_template_lines_template_fk",
      columns: [table.companyId, table.templateId],
      foreignColumns: [jobTemplates.companyId, jobTemplates.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "job_template_lines_price_item_fk",
      columns: [table.companyId, table.priceItemId],
      foreignColumns: [priceListItems.companyId, priceListItems.id],
    }),
    index("job_template_lines_template_idx").on(table.templateId),
  ],
);

/** Named lists of jobs on hold: "Waiting for the customer". */
export const queues = pgTable(
  "queues",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    unique("queues_company_id_id_key").on(table.companyId, table.id),
    uniqueIndex("queues_name_key")
      .on(table.companyId, sql`lower(${table.name})`)
      .where(sql`${table.archivedAt} is null`),
  ],
);

/**
 * fixed_date: every visit is booked on its date by itself.
 * flexible: the frequency is a guide. The visit shows as due ahead of time
 * and the office picks the day, so one area is served in one trip.
 */
export const contractBooking = pgEnum("contract_booking", [
  "fixed_date",
  "flexible",
]);

/** A maintenance contract: the same visit again and again, at its own price. */
export const contracts = pgTable(
  "contracts",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    locationId: uuid("location_id").notNull(),
    templateId: uuid("template_id").notNull(),
    frequency: frequency("frequency").notNull(),
    booking: contractBooking("booking").notNull().default("flexible"),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    /** The next booked date when fixed, the "due about" date when flexible. */
    nextVisitOn: date("next_visit_on", { mode: "string" }).notNull(),
    renewsOn: date("renews_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }),
    /** Applied to the price at renewal. 4 is 4 percent. */
    yearlyIncreasePercent: integer("yearly_increase_percent")
      .notNull()
      .default(0),
    /** Empty until the office uploads the signed agreement. */
    signedOn: date("signed_on", { mode: "string" }),
    agreementFileId: uuid("agreement_file_id"),
    /** "08:00" where the company is. */
    visitTime: text("visit_time").notNull().default("08:00"),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    technicianId: uuid("technician_id"),
    category: jobCategory("category").notNull().default("standard"),
    cancelRequestedAt: moment("cancel_requested_at"),
    cancelNote: text("cancel_note"),
    endedAt: moment("ended_at"),
    endedReason: text("ended_reason"),
    notes: text("notes"),
    createdBy: uuid("created_by"),
  },
  (table) => [
    foreignKey({
      name: "contracts_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    foreignKey({
      name: "contracts_location_fk",
      columns: [table.companyId, table.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    foreignKey({
      name: "contracts_template_fk",
      columns: [table.companyId, table.templateId],
      foreignColumns: [jobTemplates.companyId, jobTemplates.id],
    }),
    foreignKey({
      name: "contracts_technician_fk",
      columns: [table.companyId, table.technicianId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "contracts_agreement_fk",
      columns: [table.companyId, table.agreementFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: "contracts_created_by_fk",
      columns: [table.companyId, table.createdBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("contracts_company_id_id_key").on(table.companyId, table.id),
    index("contracts_location_idx").on(table.locationId),
    index("contracts_company_next_idx").on(table.companyId, table.nextVisitOn),
    check(
      "contracts_increase_range",
      sql`${table.yearlyIncreasePercent} between 0 and 100`,
    ),
  ],
);

/** The price of one visit under the contract. Replaces the price list. */
export const contractLines = pgTable(
  "contract_lines",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    contractId: uuid("contract_id").notNull(),
    priceItemId: uuid("price_item_id"),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitPriceCents: integer("unit_price_cents").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    foreignKey({
      name: "contract_lines_contract_fk",
      columns: [table.companyId, table.contractId],
      foreignColumns: [contracts.companyId, contracts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "contract_lines_price_item_fk",
      columns: [table.companyId, table.priceItemId],
      foreignColumns: [priceListItems.companyId, priceListItems.id],
    }),
    index("contract_lines_contract_idx").on(table.contractId),
    check("contract_lines_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export const jobSource = pgEnum("job_source", ["quote", "contract", "office"]);

export const jobStatus = pgEnum("job_status", [
  "draft",
  "quote",
  "work_order",
  "in_progress",
  "completed",
  /** The visit could not be done. The reason is kept. */
  "unsuccessful",
  "cancelled",
]);

export const preferredTime = pgEnum("preferred_time", [
  "mornings",
  "afternoons",
  "any",
]);

export const jobs = pgTable(
  "jobs",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    /** The short number people say: "job 17". */
    number: integer("number").notNull(),
    customerId: uuid("customer_id").notNull(),
    locationId: uuid("location_id").notNull(),
    templateId: uuid("template_id").notNull(),
    source: jobSource("source").notNull().default("office"),
    category: jobCategory("category").notNull().default("standard"),
    status: jobStatus("status").notNull().default("draft"),
    description: text("description").notNull(),
    instructions: text("instructions"),
    /** Empty for a job that is done once. */
    frequency: frequency("frequency"),
    poNumber: text("po_number"),
    /** Copied from the company, so an old job keeps its tax. */
    taxRateBasisPoints: integer("tax_rate_basis_points").notNull().default(0),
    preferredTime: preferredTime("preferred_time"),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    /** Expected gallons: for the room on the truck and the profit estimate. */
    estimatedGallons: integer("estimated_gallons").notNull().default(0),
    /** Why it was unsuccessful or cancelled. */
    closedReason: text("closed_reason"),
    /** When it was completed, unsuccessful or cancelled. */
    closedAt: moment("closed_at"),
    /** The contract this visit belongs to. */
    contractId: uuid("contract_id"),
    /** On hold in a named queue, until a date if one is set. */
    queueId: uuid("queue_id"),
    holdUntil: date("hold_until", { mode: "string" }),
    createdBy: uuid("created_by"),
  },
  (table) => [
    foreignKey({
      name: "jobs_contract_fk",
      columns: [table.companyId, table.contractId],
      foreignColumns: [contracts.companyId, contracts.id],
    }),
    foreignKey({
      name: "jobs_queue_fk",
      columns: [table.companyId, table.queueId],
      foreignColumns: [queues.companyId, queues.id],
    }),
    foreignKey({
      name: "jobs_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    foreignKey({
      name: "jobs_location_fk",
      columns: [table.companyId, table.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    foreignKey({
      name: "jobs_template_fk",
      columns: [table.companyId, table.templateId],
      foreignColumns: [jobTemplates.companyId, jobTemplates.id],
    }),
    foreignKey({
      name: "jobs_created_by_fk",
      columns: [table.companyId, table.createdBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("jobs_company_id_id_key").on(table.companyId, table.id),
    unique("jobs_company_number_key").on(table.companyId, table.number),
    index("jobs_company_status_idx").on(table.companyId, table.status),
    index("jobs_customer_idx").on(table.customerId),
    index("jobs_location_idx").on(table.locationId),
    index("jobs_contract_idx").on(table.contractId),
  ],
);

export const jobLines = pgTable(
  "job_lines",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    /** Empty for a line the office typed. */
    priceItemId: uuid("price_item_id"),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitPriceCents: integer("unit_price_cents").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    foreignKey({
      name: "job_lines_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "job_lines_price_item_fk",
      columns: [table.companyId, table.priceItemId],
      foreignColumns: [priceListItems.companyId, priceListItems.id],
    }),
    index("job_lines_job_idx").on(table.jobId),
    check("job_lines_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

/** The offer to the customer. A job has at most one. */
export const quotes = pgTable(
  "quotes",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    sentAt: moment("sent_at").notNull(),
    sentBy: uuid("sent_by"),
    acceptedAt: moment("accepted_at"),
    /** The customer's contact when they accepted. Older quotes: the name they typed. */
    acceptedName: text("accepted_name"),
    /** The quote as it was accepted. */
    signedFileId: uuid("signed_file_id"),
  },
  (table) => [
    foreignKey({
      name: "quotes_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "quotes_sent_by_fk",
      columns: [table.companyId, table.sentBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "quotes_signed_file_fk",
      columns: [table.companyId, table.signedFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    unique("quotes_job_key").on(table.jobId),
  ],
);

export const linkPurpose = pgEnum("link_purpose", [
  "quote",
  "invoice",
  "visit",
  "times",
]);

/** Private links for customers: they open one record without a login. */
export const linkTokens = pgTable(
  "link_tokens",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    purpose: linkPurpose("purpose").notNull(),
    /** The job, invoice or booking the link opens. */
    recordId: uuid("record_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: moment("expires_at").notNull(),
  },
  (table) => [
    uniqueIndex("link_tokens_token_hash_key").on(table.tokenHash),
    index("link_tokens_record_idx").on(table.recordId),
  ],
);

export const diaryKind = pgEnum("diary_kind", [
  "note",
  "status",
  "message",
  "customer",
  "file",
]);

/** Everything that happened on a job, with who and when. */
export const jobDiary = pgTable(
  "job_diary",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    kind: diaryKind("kind").notNull(),
    /** Name of the person, or "System". Kept as it was. */
    author: text("author").notNull(),
    authorId: uuid("author_id"),
    text: text("text").notNull(),
    /** Keeps entries of the same moment in the order they were written. */
    sequence: serial("sequence").notNull(),
    /** The email or text it is about: shows whether it was sent. */
    messageId: uuid("message_id").references(() => messages.id, {
      onDelete: "set null",
    }),
    fileId: uuid("file_id"),
  },
  (table) => [
    foreignKey({
      name: "job_diary_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "job_diary_author_fk",
      columns: [table.companyId, table.authorId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "job_diary_file_fk",
      columns: [table.companyId, table.fileId],
      foreignColumns: [files.companyId, files.id],
    }),
    index("job_diary_job_idx").on(table.jobId, table.createdAt),
  ],
);

/** Filters of a list that someone keeps under a name. */
export const savedViews = pgTable(
  "saved_views",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    userId: uuid("user_id").notNull(),
    page: text("page").notNull(),
    name: text("name").notNull(),
    /** The settings as they stand in the address: "view=quotes&county=Lee". */
    query: text("query").notNull(),
  },
  (table) => [
    foreignKey({
      name: "saved_views_user_fk",
      columns: [table.companyId, table.userId],
      foreignColumns: [users.companyId, users.id],
    }).onDelete("cascade"),
    index("saved_views_user_idx").on(table.userId),
  ],
);
