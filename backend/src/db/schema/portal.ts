import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { identity, moment } from "./columns.ts";
import { customers, locations } from "./customers.ts";
import { jobs, preferredTime } from "./jobs.ts";

/*
 * Module 8: what a customer asks for from the portal. The office makes a job
 * of a request, or closes it with a reason.
 */

/** new: waiting for the office. converted: it is a job. closed: not done. */
export const serviceRequestStatus = pgEnum("service_request_status", [
  "new",
  "converted",
  "closed",
]);

export const serviceRequests = pgTable(
  "service_requests",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    locationId: uuid("location_id").notNull(),
    /** What the customer wrote. */
    note: text("note").notNull(),
    preferredTime: preferredTime("preferred_time"),
    /** The trap is backing up: the office treats it as an emergency. */
    urgent: boolean("urgent").notNull().default(false),
    status: serviceRequestStatus("status").notNull().default("new"),
    /** The job made from it. */
    jobId: uuid("job_id"),
    /** The portal login that sent it. */
    requestedBy: uuid("requested_by"),
    handledAt: moment("handled_at"),
    handledBy: uuid("handled_by"),
    /** Why the office closed it without a job. */
    closedReason: text("closed_reason"),
  },
  (table) => [
    foreignKey({
      name: "service_requests_customer_fk",
      columns: [table.companyId, table.customerId],
      foreignColumns: [customers.companyId, customers.id],
    }),
    foreignKey({
      name: "service_requests_location_fk",
      columns: [table.companyId, table.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    foreignKey({
      name: "service_requests_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }),
    foreignKey({
      name: "service_requests_requested_by_fk",
      columns: [table.companyId, table.requestedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "service_requests_handled_by_fk",
      columns: [table.companyId, table.handledBy],
      foreignColumns: [users.companyId, users.id],
    }),
    index("service_requests_company_status_idx").on(
      table.companyId,
      table.status,
    ),
    index("service_requests_customer_idx").on(table.customerId),
    check(
      "service_requests_job_when_converted",
      sql`(${table.status} = 'converted') = (${table.jobId} is not null)`,
    ),
    check(
      "service_requests_handled_when_done",
      sql`(${table.status} = 'new') = (${table.handledAt} is null)`,
    ),
    check(
      "service_requests_reason_when_closed",
      sql`(${table.status} = 'closed') = (${table.closedReason} is not null)`,
    ),
  ],
);
