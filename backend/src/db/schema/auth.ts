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
import { identity, moment } from "./columns.ts";
import { customers } from "./customers.ts";

/*
 * Module 1: companies, people, logins, numbers, files and messages.
 *
 * Every table carries company_id. A reference to another table uses both
 * columns (company_id, id), so the database itself refuses a row that points
 * into another company.
 */

export const companies = pgTable("companies", {
  ...identity(),
  name: text("name").notNull(),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zip: text("zip"),
  county: text("county"),
  phone: text("phone"),
  email: text("email"),
  website: text("website"),
  /** Hauler license, printed on the manifest. */
  licenseNumber: text("license_number"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  logoFileId: uuid("logo_file_id"),
  timeZone: text("time_zone").notNull().default("America/New_York"),
  /** Hundredths of a percent: 6.5% is 650. */
  taxRateBasisPoints: integer("tax_rate_basis_points").notNull().default(0),
  /** Shown on the invoice link: how to pay by check, bank transfer or phone. */
  paymentInstructions: text("payment_instructions"),
  laborCentsPerHour: integer("labor_cents_per_hour").notNull().default(0),
  fuelCentsPerJob: integer("fuel_cents_per_job").notNull().default(0),
  /** What the facility charges. $0.18 per gallon is 1800. */
  disposalCentsPer100Gallons: integer("disposal_cents_per_100_gallons")
    .notNull()
    .default(1800),
  /* The rule switches of the Settings page. */
  holdReportUntilPaid: boolean("hold_report_until_paid")
    .notNull()
    .default(true),
  remindCustomers: boolean("remind_customers").notNull().default(true),
  sendInvoiceOnCompletion: boolean("send_invoice_on_completion")
    .notNull()
    .default(true),
  /** A visit is completed: the card the customer saved is charged. */
  chargeSavedCards: boolean("charge_saved_cards").notNull().default(true),
  textTechnicianOnBooking: boolean("text_technician_on_booking")
    .notNull()
    .default(true),
  technicianSeesPrices: boolean("technician_sees_prices")
    .notNull()
    .default(false),
});

export const userStatus = pgEnum("user_status", [
  "invited",
  "active",
  "revoked",
]);

export const users = pgTable(
  "users",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    /** Two letters for the avatar. */
    initials: text("initials").notNull(),
    /** Always lower case. One email is one login, in any company. */
    email: text("email").notNull(),
    /** With country code: +12395550142. */
    mobile: text("mobile"),
    /** Empty until the person accepts the invite. */
    passwordHash: text("password_hash"),
    status: userStatus("status").notNull().default("invited"),
    lastLoginAt: moment("last_login_at"),
    /** Portal logins only: the customer whose records they see. */
    customerId: uuid("customer_id"),
    /**
     * Deleted from the staff list. The row stays only because past visits,
     * reports or invoices name the person; the email is free again.
     */
    deletedAt: moment("deleted_at"),
  },
  (table) => [
    foreignKey({
      name: "users_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    index("users_customer_idx").on(table.customerId),
    uniqueIndex("users_email_key")
      .on(table.email)
      .where(sql`${table.deletedAt} is null`),
    unique("users_company_id_id_key").on(table.companyId, table.id),
    check(
      "users_email_lower_case",
      sql`${table.email} = lower(${table.email})`,
    ),
    check(
      "users_active_has_password",
      sql`${table.status} <> 'active' or ${table.passwordHash} is not null`,
    ),
  ],
);

export const role = pgEnum("role", ["admin", "technician", "customer"]);

/** The role of a person. An admin does everything a technician does too. */
export const userRoles = pgTable(
  "user_roles",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    userId: uuid("user_id").notNull(),
    role: role("role").notNull(),
  },
  (table) => [
    foreignKey({
      name: "user_roles_user_fk",
      columns: [table.companyId, table.userId],
      foreignColumns: [users.companyId, users.id],
    }).onDelete("cascade"),
    unique("user_roles_user_role_key").on(table.userId, table.role),
  ],
);

/** admin: the office panel. user: technicians and customers. */
export const site = pgEnum("site", ["admin", "user"]);

export const sessions = pgTable(
  "sessions",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    userId: uuid("user_id").notNull(),
    /** A login works only on the site it was made on. */
    site: site("site").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: moment("expires_at").notNull(),
    /**
     * An admin looking at a customer's portal: the login reads that
     * customer's records and changes nothing.
     */
    viewAsCustomerId: uuid("view_as_customer_id"),
  },
  (table) => [
    foreignKey({
      name: "sessions_user_fk",
      columns: [table.companyId, table.userId],
      foreignColumns: [users.companyId, users.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "sessions_view_as_customer_fk",
      columns: [table.companyId, table.viewAsCustomerId],
      foreignColumns: [customers.companyId, customers.id],
    }).onDelete("cascade"),
    check(
      "sessions_view_as_on_user_site",
      sql`${table.viewAsCustomerId} is null or ${table.site} = 'user'`,
    ),
    uniqueIndex("sessions_token_hash_key").on(table.tokenHash),
    index("sessions_user_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const authTokenPurpose = pgEnum("auth_token_purpose", [
  "invite",
  "reset",
  /** An admin opens a customer's portal, read only. */
  "view_as",
]);

/** Links that let a person choose a password. Each works once. */
export const authTokens = pgTable(
  "auth_tokens",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    userId: uuid("user_id").notNull(),
    purpose: authTokenPurpose("purpose").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: moment("expires_at").notNull(),
    usedAt: moment("used_at"),
    /** The customer whose portal a view_as link opens. */
    customerId: uuid("customer_id"),
  },
  (table) => [
    foreignKey({
      name: "auth_tokens_user_fk",
      columns: [table.companyId, table.userId],
      foreignColumns: [users.companyId, users.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "auth_tokens_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }).onDelete("cascade"),
    check(
      "auth_tokens_customer_for_view_as",
      // As text: a value added to an enum cannot be used in the same migration.
      sql`(${table.purpose}::text = 'view_as') = (${table.customerId} is not null)`,
    ),
    uniqueIndex("auth_tokens_token_hash_key").on(table.tokenHash),
    index("auth_tokens_user_idx").on(table.userId),
  ],
);

/** The next number of each kind: job 17, INV-0116, M-1024, L-0042. */
export const counters = pgTable(
  "counters",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
  },
  (table) => [
    unique("counters_company_name_key").on(table.companyId, table.name),
  ],
);

/** Uploaded and generated files. The bytes live in the storage module. */
export const files = pgTable(
  "files",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    /** Path inside UPLOAD_DIR, or the key once files move to S3. */
    path: text("path").notNull(),
    originalName: text("original_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedBy: uuid("uploaded_by"),
  },
  (table) => [
    foreignKey({
      name: "files_uploaded_by_fk",
      columns: [table.companyId, table.uploadedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("files_company_id_id_key").on(table.companyId, table.id),
    unique("files_path_key").on(table.path),
  ],
);

export const messageChannel = pgEnum("message_channel", ["email", "text"]);

export const messageStatus = pgEnum("message_status", [
  "queued",
  "sent",
  "failed",
  /** The SMTP or Twilio keys are not set, so nothing was sent. */
  "not_configured",
]);

/** Every email and text, sent or not. */
export const messages = pgTable(
  "messages",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    channel: messageChannel("channel").notNull(),
    recipient: text("recipient").notNull(),
    template: text("template").notNull(),
    subject: text("subject"),
    /** What was said, with private links replaced by "[private link]". */
    body: text("body").notNull(),
    /** The full text, encrypted. Removed as soon as the message is done. */
    sealedBody: text("sealed_body"),
    status: messageStatus("status").notNull().default("queued"),
    sentAt: moment("sent_at"),
    /** Why the last try failed. For the log, not for customers. */
    error: text("error"),
    /** The person it was sent to, when they have a login. */
    userId: uuid("user_id"),
    /** Stored files that go with an email. */
    attachmentFileIds: uuid("attachment_file_ids")
      .array()
      .notNull()
      .default(sql`'{}'`),
  },
  (table) => [
    foreignKey({
      name: "messages_user_fk",
      columns: [table.companyId, table.userId],
      foreignColumns: [users.companyId, users.id],
    }).onDelete("cascade"),
    index("messages_company_created_idx").on(table.companyId, table.createdAt),
    index("messages_user_idx").on(table.userId),
  ],
);
