import { and, asc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import {
  customers,
  invoiceJobs,
  invoices,
  loadPickups,
  locations,
  serviceReports,
  truckLoads,
  trucks,
} from "../../db/schema/index.ts";
import { startOfDay, type DateString } from "../../lib/dates.ts";
import { paidOf, summarize, type InvoiceSummary } from "../invoices/summary.ts";

/*
 * The sums the dashboard and the reports share, so the same question always
 * gets the same answer on both.
 *
 * Revenue is what the invoices sent in a range charge before tax: the tax is
 * the state's money. Gallons collected are the gallons of the service reports
 * signed in a range.
 */

/** Days from "from" up to "to", either end open. */
export type OpenRange = { from: DateString | null; to: DateString | null };

export type IssuedInvoice = {
  id: string;
  number: number;
  customerId: string;
  customer: string;
  place: string | null;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  issuedOn: DateString;
  jobs: number;
};

/** Invoices sent to the customer in a range. Drafts and void ones do not count. */
export async function invoicesIssued(
  executor: Executor,
  companyId: string,
  range: OpenRange,
): Promise<IssuedInvoice[]> {
  const rows = await executor
    .select({
      id: invoices.id,
      number: invoices.number,
      customerId: invoices.customerId,
      customer: customers.name,
      place: locations.name,
      subtotalCents: invoices.subtotalCents,
      taxCents: invoices.taxCents,
      totalCents: invoices.totalCents,
      issuedOn: invoices.issuedOn,
      jobs: sql<number>`(select count(*) from ${invoiceJobs}
        where ${invoiceJobs.invoiceId} = ${invoices.id} and ${invoiceJobs.live})::int`,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(locations, eq(locations.id, invoices.locationId))
    .where(
      and(
        eq(invoices.companyId, companyId),
        eq(invoices.status, "sent"),
        range.from ? gte(invoices.issuedOn, range.from) : undefined,
        range.to ? lt(invoices.issuedOn, range.to) : undefined,
      ),
    )
    .orderBy(asc(invoices.issuedOn), asc(invoices.number));
  // A sent invoice always has its date: the database checks it.
  return rows.map((row) => ({ ...row, issuedOn: row.issuedOn ?? "" }));
}

export type Revenue = {
  cents: number;
  jobs: number;
  /** Revenue per job, or null without jobs. */
  averageCents: number | null;
};

export function revenueOf(rows: readonly IssuedInvoice[]): Revenue {
  const cents = rows.reduce((sum, row) => sum + row.subtotalCents, 0);
  const jobs = rows.reduce((sum, row) => sum + row.jobs, 0);
  return {
    cents,
    jobs,
    averageCents: jobs > 0 ? Math.round(cents / jobs) : null,
  };
}

export type Unpaid = InvoiceSummary & {
  customerId: string;
  customer: string;
  place: string | null;
  /** Jobs on it whose signed report waits for the payment. */
  reportsHeld: number;
};

/**
 * Sent invoices with money still owed today, the longest overdue first.
 * A range picks them by the day they were sent.
 */
export async function unpaidInvoices(
  executor: Executor,
  companyId: string,
  today: DateString,
  range: OpenRange = { from: null, to: null },
): Promise<Unpaid[]> {
  const rows = await executor
    .select({
      invoice: invoices,
      customer: customers.name,
      place: locations.name,
      reportsHeld: sql<number>`(select count(*) from ${invoiceJobs} ij
        join ${serviceReports} sr on sr.job_id = ij.job_id
        where ij.invoice_id = ${invoices.id} and ij.live
        and sr.status = 'held')::int`,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(locations, eq(locations.id, invoices.locationId))
    .where(
      and(
        eq(invoices.companyId, companyId),
        eq(invoices.status, "sent"),
        range.from ? gte(invoices.issuedOn, range.from) : undefined,
        range.to ? lt(invoices.issuedOn, range.to) : undefined,
      ),
    );
  const paid = await paidOf(
    executor,
    rows.map((row) => row.invoice.id),
  );
  return rows
    .map((row) => ({
      ...summarize(row.invoice, paid.get(row.invoice.id), today),
      customerId: row.invoice.customerId,
      customer: row.customer,
      place: row.place,
      reportsHeld: row.reportsHeld,
    }))
    .filter((row) => row.balanceCents > 0)
    .sort(
      (a, b) =>
        (a.dueOn ?? a.issuedOn ?? "").localeCompare(
          b.dueOn ?? b.issuedOn ?? "",
        ) || a.number - b.number,
    );
}

export type DayGallons = { date: DateString; gallons: number; jobs: number };

/** Gallons of the reports signed on each day of a range, where the company is. */
export async function gallonsByDay(
  executor: Executor,
  companyId: string,
  timeZone: string,
  range: OpenRange,
): Promise<DayGallons[]> {
  const day = sql<string>`((${serviceReports.lockedAt} at time zone ${timeZone})::date)::text`;
  return (
    executor
      .select({
        date: day,
        gallons: sql<number>`coalesce(sum(${serviceReports.totalGallons}), 0)::int`,
        jobs: sql<number>`count(*)::int`,
      })
      .from(serviceReports)
      .where(
        and(
          eq(serviceReports.companyId, companyId),
          ne(serviceReports.status, "in_progress"),
          range.from
            ? gte(serviceReports.lockedAt, startOfDay(range.from, timeZone))
            : undefined,
          range.to
            ? lt(serviceReports.lockedAt, startOfDay(range.to, timeZone))
            : undefined,
        ),
      )
      // By position: the zone is a parameter, and Postgres cannot tell that
      // the one in the list and the one in the grouping are the same.
      .groupBy(sql`1`)
      .orderBy(sql`1`)
  );
}

export const sumGallons = (days: readonly DayGallons[]) => ({
  gallons: days.reduce((sum, day) => sum + day.gallons, 0),
  jobs: days.reduce((sum, day) => sum + day.jobs, 0),
});

export type TruckNow = {
  id: string;
  name: string;
  capacityGallons: number;
  defaultDriverId: string | null;
  onBoardGallons: number;
};

/** The trucks in use, with the gallons of their open load. */
export async function trucksNow(
  executor: Executor,
  companyId: string,
): Promise<TruckNow[]> {
  const fleet = await executor
    .select()
    .from(trucks)
    .where(and(eq(trucks.companyId, companyId), isNull(trucks.archivedAt)))
    .orderBy(asc(trucks.name));
  const loads =
    fleet.length === 0
      ? []
      : await executor
          .select({
            truckId: truckLoads.truckId,
            gallons: sql<number>`coalesce(sum(${loadPickups.gallons}), 0)::int`,
          })
          .from(truckLoads)
          .leftJoin(loadPickups, eq(loadPickups.loadId, truckLoads.id))
          .where(
            and(
              eq(truckLoads.companyId, companyId),
              eq(truckLoads.status, "open"),
              inArray(
                truckLoads.truckId,
                fleet.map((truck) => truck.id),
              ),
            ),
          )
          .groupBy(truckLoads.truckId);
  return fleet.map((truck) => ({
    id: truck.id,
    name: truck.name,
    capacityGallons: truck.tankGallons.reduce((sum, tank) => sum + tank, 0),
    defaultDriverId: truck.defaultDriverId,
    onBoardGallons:
      loads.find((load) => load.truckId === truck.id)?.gallons ?? 0,
  }));
}

/** Gallons waiting on every open load, archived trucks included. */
export async function gallonsOnTrucks(
  executor: Executor,
  companyId: string,
): Promise<number> {
  const [row] = await executor
    .select({
      gallons: sql<number>`coalesce(sum(${loadPickups.gallons}), 0)::int`,
    })
    .from(loadPickups)
    .innerJoin(truckLoads, eq(truckLoads.id, loadPickups.loadId))
    .where(
      and(eq(truckLoads.companyId, companyId), eq(truckLoads.status, "open")),
    );
  return row?.gallons ?? 0;
}
