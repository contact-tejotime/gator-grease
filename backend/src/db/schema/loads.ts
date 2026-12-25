import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { companies, files, users } from "./auth.ts";
import { identity, moment } from "./columns.ts";
import { jobs } from "./jobs.ts";
import { trucks } from "./scheduling.ts";

/*
 * Module 6: the disposal facility, truck loads with their pickups, the
 * disposal report of each load, the state's grease waste manifest of each
 * job, and the rule that says when a manifest must be sent.
 */

/** The one facility the trucks empty at. Printed in part C of every manifest. */
export const disposalFacilities = pgTable(
  "disposal_facilities",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    address: text("address"),
    city: text("city"),
    state: text("state").notNull().default("FL"),
    zip: text("zip"),
    county: text("county"),
    phone: text("phone"),
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    permitNumber: text("permit_number"),
    /** "Disposal facility certified or permitted?" on the manifest. */
    certified: boolean("certified").notNull().default(true),
  },
  (table) => [
    unique("disposal_facilities_company_id_id_key").on(
      table.companyId,
      table.id,
    ),
    unique("disposal_facilities_company_key").on(table.companyId),
  ],
);

/**
 * open: collecting. disposed: emptied at the facility, its manifests can be
 * sent. closed: the office checked the gallons.
 */
export const loadStatus = pgEnum("load_status", ["open", "disposed", "closed"]);

/** What one truck collects between two disposal runs. "L-0042". */
export const truckLoads = pgTable(
  "truck_loads",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    number: integer("number").notNull(),
    truckId: uuid("truck_id").notNull(),
    status: loadStatus("status").notNull().default("open"),
    openedBy: uuid("opened_by"),
    closedAt: moment("closed_at"),
    closedBy: uuid("closed_by"),
    /** Why received and collected gallons differ. Needed to close then. */
    closeNote: text("close_note"),
  },
  (table) => [
    foreignKey({
      name: "truck_loads_truck_fk",
      columns: [table.companyId, table.truckId],
      foreignColumns: [trucks.companyId, trucks.id],
    }),
    foreignKey({
      name: "truck_loads_opened_by_fk",
      columns: [table.companyId, table.openedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "truck_loads_closed_by_fk",
      columns: [table.companyId, table.closedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("truck_loads_company_id_id_key").on(table.companyId, table.id),
    unique("truck_loads_number_key").on(table.companyId, table.number),
    uniqueIndex("truck_loads_one_open_key")
      .on(table.truckId)
      .where(sql`${table.status} = 'open'`),
    check(
      "truck_loads_closed_when_closed",
      sql`(${table.status} = 'closed') = (${table.closedAt} is not null)`,
    ),
  ],
);

/** Gallons that went on a load. No job: gallons on board before this system. */
export const loadPickups = pgTable(
  "load_pickups",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    loadId: uuid("load_id").notNull(),
    jobId: uuid("job_id"),
    gallons: integer("gallons").notNull(),
    note: text("note"),
    addedBy: uuid("added_by"),
  },
  (table) => [
    foreignKey({
      name: "load_pickups_load_fk",
      columns: [table.companyId, table.loadId],
      foreignColumns: [truckLoads.companyId, truckLoads.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "load_pickups_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }),
    foreignKey({
      name: "load_pickups_added_by_fk",
      columns: [table.companyId, table.addedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    index("load_pickups_load_idx").on(table.loadId),
    uniqueIndex("load_pickups_job_key")
      .on(table.jobId)
      .where(sql`${table.jobId} is not null`),
    check("load_pickups_gallons_positive", sql`${table.gallons} > 0`),
  ],
);

/**
 * One per load, filled at the facility: internal, never sent to customers.
 * The ticket photo and the signatures can come before the rest, so every
 * field waits until "recorded at" is set.
 */
export const disposalReports = pgTable(
  "disposal_reports",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    loadId: uuid("load_id").notNull(),
    facilityId: uuid("facility_id"),
    disposedOn: date("disposed_on", { mode: "string" }),
    /** Who drove the load to the facility. */
    takenBy: uuid("taken_by"),
    /** The person at the facility who received it. */
    operatorName: text("operator_name"),
    gallonsReceived: integer("gallons_received"),
    ticketNumber: text("ticket_number"),
    ticketPhotoFileId: uuid("ticket_photo_file_id"),
    haulerName: text("hauler_name"),
    haulerSignatureFileId: uuid("hauler_signature_file_id"),
    haulerSignedAt: moment("hauler_signed_at"),
    operatorSignatureFileId: uuid("operator_signature_file_id"),
    operatorSignedAt: moment("operator_signed_at"),
    note: text("note"),
    recordedBy: uuid("recorded_by"),
    recordedAt: moment("recorded_at"),
  },
  (table) => [
    foreignKey({
      name: "disposal_reports_load_fk",
      columns: [table.companyId, table.loadId],
      foreignColumns: [truckLoads.companyId, truckLoads.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "disposal_reports_facility_fk",
      columns: [table.companyId, table.facilityId],
      foreignColumns: [disposalFacilities.companyId, disposalFacilities.id],
    }),
    foreignKey({
      name: "disposal_reports_taken_by_fk",
      columns: [table.companyId, table.takenBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "disposal_reports_recorded_by_fk",
      columns: [table.companyId, table.recordedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "disposal_reports_ticket_photo_fk",
      columns: [table.companyId, table.ticketPhotoFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: "disposal_reports_hauler_signature_fk",
      columns: [table.companyId, table.haulerSignatureFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: "disposal_reports_operator_signature_fk",
      columns: [table.companyId, table.operatorSignatureFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    unique("disposal_reports_load_key").on(table.loadId),
    check(
      "disposal_reports_recorded_complete",
      sql`${table.recordedAt} is null or (${table.disposedOn} is not null and ${table.gallonsReceived} is not null)`,
    ),
    check(
      "disposal_reports_gallons_positive",
      sql`${table.gallonsReceived} is null or ${table.gallonsReceived} >= 0`,
    ),
  ],
);

/**
 * waiting_for_disposal: the load is still on the truck. ready_to_send: the
 * days to send it are running. sent: emailed or handed over.
 */
export const manifestStatus = pgEnum("manifest_status", [
  "waiting_for_disposal",
  "ready_to_send",
  "sent",
]);

/** The state's grease waste service manifest of one job. "M-1024". */
export const manifests = pgTable(
  "manifests",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    number: integer("number").notNull(),
    jobId: uuid("job_id").notNull(),
    /** Empty when the company had no truck to put the gallons on. */
    loadId: uuid("load_id"),
    removedOn: date("removed_on", { mode: "string" }).notNull(),
    /** "Service during business hours", from the Sign screen. */
    openForBusiness: boolean("open_for_business").notNull(),
    status: manifestStatus("status").notNull().default("waiting_for_disposal"),
    /** Worked out from the rule once the days start running. */
    dueOn: date("due_on", { mode: "string" }),
    /** Parts A to C as printed, kept when the manifest is sent. */
    printed: jsonb("printed"),
    sentToRestaurantAt: moment("sent_to_restaurant_at"),
    sentToCountyAt: moment("sent_to_county_at"),
    sentToCityAt: moment("sent_to_city_at"),
    sentBy: uuid("sent_by"),
    /** "email", or "hand" when the office delivered it another way. */
    sentHow: text("sent_how"),
    pdfFileId: uuid("pdf_file_id"),
  },
  (table) => [
    foreignKey({
      name: "manifests_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }),
    foreignKey({
      name: "manifests_load_fk",
      columns: [table.companyId, table.loadId],
      foreignColumns: [truckLoads.companyId, truckLoads.id],
    }),
    foreignKey({
      name: "manifests_sent_by_fk",
      columns: [table.companyId, table.sentBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "manifests_pdf_fk",
      columns: [table.companyId, table.pdfFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    unique("manifests_company_id_id_key").on(table.companyId, table.id),
    unique("manifests_number_key").on(table.companyId, table.number),
    unique("manifests_job_key").on(table.jobId),
    index("manifests_load_idx").on(table.loadId),
    index("manifests_status_idx").on(table.companyId, table.status),
    check(
      "manifests_sent_when_sent",
      sql`(${table.status} = 'sent') = (${table.printed} is not null)`,
    ),
  ],
);

/** When the days to send a manifest start counting. */
export const manifestClock = pgEnum("manifest_clock", ["disposal", "removal"]);

/** Per state, because other states use other forms and deadlines. */
export const manifestRules = pgTable(
  "manifest_rules",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    state: text("state").notNull(),
    form: text("form").notNull(),
    days: integer("days").notNull(),
    countedFrom: manifestClock("counted_from").notNull().default("disposal"),
    yearsKept: integer("years_kept").notNull(),
  },
  (table) => [
    unique("manifest_rules_state_key").on(table.companyId, table.state),
    check("manifest_rules_days_range", sql`${table.days} between 1 and 365`),
    check(
      "manifest_rules_years_range",
      sql`${table.yearsKept} between 1 and 30`,
    ),
  ],
);
