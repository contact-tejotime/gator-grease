import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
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
import { companies, files } from "./auth.ts";
import { identity, moment } from "./columns.ts";

/* Module 2: customers, their locations and traps, and the authorities. */

export const invoiceMode = pgEnum("invoice_mode", ["per_visit", "combined"]);

/** Who owns the restaurants and pays the bills. */
export const customers = pgTable(
  "customers",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    billingName: text("billing_name"),
    billingPhone: text("billing_phone"),
    billingAddress: text("billing_address"),
    billingCity: text("billing_city"),
    billingState: text("billing_state"),
    billingZip: text("billing_zip"),
    /** One address for the documents of every location. */
    documentsEmail: text("documents_email"),
    /** Days to pay. Empty means cash on delivery. */
    termsDays: integer("terms_days").default(7),
    invoiceMode: invoiceMode("invoice_mode").notNull().default("per_visit"),
    notes: text("notes"),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    unique("customers_company_id_id_key").on(table.companyId, table.id),
    index("customers_company_name_idx").on(table.companyId, table.name),
  ],
);

/** One restaurant. */
export const locations = pgTable(
  "locations",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    name: text("name").notNull(),
    address: text("address").notNull(),
    city: text("city").notNull(),
    state: text("state").notNull().default("FL"),
    zip: text("zip"),
    /** Decides which county receives the manifest. */
    county: text("county").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    /** The person the technician meets and calls. */
    contactName: text("contact_name"),
    contactRole: text("contact_role"),
    contactPhone: text("contact_phone"),
    contactEmail: text("contact_email"),
    managerName: text("manager_name"),
    managerPhone: text("manager_phone"),
    /** Door, gate code, allowed hours. Shown to the technician. */
    accessNotes: text("access_notes"),
    businessHours: text("business_hours"),
    /** Gets a copy of this location's documents. */
    documentsCopyEmail: text("documents_copy_email"),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    foreignKey({
      name: "locations_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    unique("locations_company_id_id_key").on(table.companyId, table.id),
    index("locations_customer_idx").on(table.customerId),
  ],
);

export const trapKind = pgEnum("trap_kind", [
  "inside_trap",
  "outside_interceptor",
]);

export const traps = pgTable(
  "traps",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    locationId: uuid("location_id").notNull(),
    /** Trap 1 to 8, as on the manifest. */
    number: integer("number").notNull(),
    kind: trapKind("kind").notNull(),
    capacityGallons: integer("capacity_gallons").notNull(),
    /** The crew's estimate, until a technician confirms the size. */
    capacityEstimated: boolean("capacity_estimated").notNull().default(false),
    position: text("position"),
    photoFileId: uuid("photo_file_id"),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    foreignKey({
      name: "traps_location_fk",
      columns: [table.companyId, table.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    foreignKey({
      name: "traps_photo_fk",
      columns: [table.companyId, table.photoFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    unique("traps_company_id_id_key").on(table.companyId, table.id),
    uniqueIndex("traps_location_number_key")
      .on(table.locationId, table.number)
      .where(sql`${table.archivedAt} is null`),
    check("traps_number_range", sql`${table.number} between 1 and 8`),
    check("traps_capacity_positive", sql`${table.capacityGallons} > 0`),
  ],
);

export const authorityKind = pgEnum("authority_kind", ["county", "city"]);

/** Counties and cities that receive a copy of each manifest. */
export const authorities = pgTable(
  "authorities",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    kind: authorityKind("kind").notNull(),
    name: text("name").notNull(),
    state: text("state").notNull().default("FL"),
    manifestEmail: text("manifest_email"),
  },
  (table) => [
    uniqueIndex("authorities_name_key").on(
      table.companyId,
      table.kind,
      table.state,
      sql`lower(${table.name})`,
    ),
  ],
);
