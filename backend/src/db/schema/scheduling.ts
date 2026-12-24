import { sql } from "drizzle-orm";
import {
  check,
  date,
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
import { companies, users } from "./auth.ts";
import { identity, moment } from "./columns.ts";
import { jobs } from "./jobs.ts";

/*
 * Module 4: trucks, bookings on the dispatch board, jobs handed back by a
 * technician, times offered to a customer, and days the company is closed.
 * Contracts and queues live with the jobs in jobs.ts.
 */

export const trucks = pgTable(
  "trucks",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    /** Gallons of tank 1 to 4, as printed on the manifest. Together: the capacity. */
    tankGallons: integer("tank_gallons").array().notNull(),
    /** The technician who usually drives it. */
    defaultDriverId: uuid("default_driver_id"),
    archivedAt: moment("archived_at"),
  },
  (table) => [
    foreignKey({
      name: "trucks_default_driver_fk",
      columns: [table.companyId, table.defaultDriverId],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("trucks_company_id_id_key").on(table.companyId, table.id),
    uniqueIndex("trucks_name_key")
      .on(table.companyId, sql`lower(${table.name})`)
      .where(sql`${table.archivedAt} is null`),
    check(
      "trucks_tanks_range",
      sql`cardinality(${table.tankGallons}) between 1 and 4`,
    ),
  ],
);

export const bookingKind = pgEnum("booking_kind", [
  "visit",
  "disposal_run",
  "survey",
]);

/**
 * The technician moves a visit through these from their phone. handed_back:
 * they cannot do it, and the office gives it another time or technician.
 */
export const bookingStatus = pgEnum("booking_status", [
  "scheduled",
  "on_my_way",
  "on_site",
  "done",
  "handed_back",
  "cancelled",
]);

/**
 * A block on the dispatch board. The migration adds what Drizzle cannot say:
 * one technician never has two live bookings at the same time.
 */
export const bookings = pgTable(
  "bookings",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    /** Empty for a disposal run or a survey. */
    jobId: uuid("job_id"),
    kind: bookingKind("kind").notNull().default("visit"),
    technicianId: uuid("technician_id").notNull(),
    truckId: uuid("truck_id"),
    startsAt: moment("starts_at").notNull(),
    endsAt: moment("ends_at").notNull(),
    status: bookingStatus("status").notNull().default("scheduled"),
    /** For the room on the truck. Copied from the job when it is booked. */
    estimatedGallons: integer("estimated_gallons").notNull().default(0),
    /** The arrival time the technician promised with "On my way". */
    arrivesAt: moment("arrives_at"),
    onMyWayAt: moment("on_my_way_at"),
    startedAt: moment("started_at"),
    finishedAt: moment("finished_at"),
    reminderSentAt: moment("reminder_sent_at"),
    /** For a disposal run or a survey: what it is about. */
    note: text("note"),
    createdBy: uuid("created_by"),
  },
  (table) => [
    foreignKey({
      name: "bookings_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }),
    foreignKey({
      name: "bookings_technician_fk",
      columns: [table.companyId, table.technicianId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "bookings_truck_fk",
      columns: [table.companyId, table.truckId],
      foreignColumns: [trucks.companyId, trucks.id],
    }),
    foreignKey({
      name: "bookings_created_by_fk",
      columns: [table.companyId, table.createdBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("bookings_company_id_id_key").on(table.companyId, table.id),
    index("bookings_company_starts_idx").on(table.companyId, table.startsAt),
    index("bookings_technician_idx").on(table.technicianId, table.startsAt),
    uniqueIndex("bookings_one_live_per_job_key")
      .on(table.jobId)
      .where(
        sql`${table.status} in ('scheduled', 'on_my_way', 'on_site', 'handed_back')`,
      ),
    check(
      "bookings_ends_after_start",
      sql`${table.endsAt} > ${table.startsAt}`,
    ),
    check(
      "bookings_visit_has_job",
      sql`(${table.kind} = 'visit') = (${table.jobId} is not null)`,
    ),
  ],
);

export const handBackReason = pgEnum("hand_back_reason", [
  "truck_full",
  "running_late",
  "no_site_access",
  "equipment_problem",
  "not_available",
  "other",
]);

export const handBackOutcome = pgEnum("hand_back_outcome", [
  "rescheduled",
  "reassigned",
]);

/** "Cannot do this job", sent from the technician's phone. */
export const handBacks = pgTable(
  "hand_backs",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    bookingId: uuid("booking_id").notNull(),
    jobId: uuid("job_id").notNull(),
    technicianId: uuid("technician_id").notNull(),
    reason: handBackReason("reason").notNull(),
    note: text("note"),
    /** Empty while the job waits on the board. */
    outcome: handBackOutcome("outcome"),
    decidedBy: uuid("decided_by"),
    decidedAt: moment("decided_at"),
  },
  (table) => [
    foreignKey({
      name: "hand_backs_booking_fk",
      columns: [table.companyId, table.bookingId],
      foreignColumns: [bookings.companyId, bookings.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "hand_backs_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "hand_backs_technician_fk",
      columns: [table.companyId, table.technicianId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "hand_backs_decided_by_fk",
      columns: [table.companyId, table.decidedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    index("hand_backs_job_idx").on(table.jobId),
  ],
);

export const offerStatus = pgEnum("offer_status", [
  "offered",
  "chosen",
  "declined",
]);

/** Times the office offered a customer. They pick one from a private link. */
export const timeOffers = pgTable(
  "time_offers",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    technicianId: uuid("technician_id").notNull(),
    truckId: uuid("truck_id"),
    startsAt: moment("starts_at").notNull(),
    endsAt: moment("ends_at").notNull(),
    status: offerStatus("status").notNull().default("offered"),
    chosenAt: moment("chosen_at"),
  },
  (table) => [
    foreignKey({
      name: "time_offers_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "time_offers_technician_fk",
      columns: [table.companyId, table.technicianId],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "time_offers_truck_fk",
      columns: [table.companyId, table.truckId],
      foreignColumns: [trucks.companyId, trucks.id],
    }),
    index("time_offers_job_idx").on(table.jobId),
  ],
);

/** Days nobody works: holidays. The board and the suggestions skip them. */
export const closedDays = pgTable(
  "closed_days",
  {
    ...identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    date: date("date", { mode: "string" }).notNull(),
    reason: text("reason").notNull(),
  },
  (table) => [unique("closed_days_date_key").on(table.companyId, table.date)],
);
