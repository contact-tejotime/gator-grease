import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  ne,
  sql,
} from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  bookings,
  disposalReports,
  handBacks,
  loadPickups,
  serviceReports,
  truckLoads,
  trucks,
  userRoles,
  users,
} from "../../db/schema/index.ts";
import { csvFile } from "../../lib/csv.ts";
import {
  addDays,
  daysBetween,
  startOfDay,
  type DateString,
} from "../../lib/dates.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { paidOf } from "../invoices/summary.ts";
import { gallonGap, loadLabel } from "../loads/rules.ts";
import { worksInField } from "../scheduling/common.ts";
import {
  gallonsByDay,
  gallonsOnTrucks,
  invoicesIssued,
  revenueOf,
  unpaidInvoices,
  type OpenRange,
} from "./figures.ts";
import { bucketIndex, bucketsOf, type DayRange } from "./periods.ts";

/*
 * The business reports: revenue by customer, gallons and disposal, the
 * technicians' jobs and hours, and the unpaid invoices. Each covers any
 * range of days, or all of them, and each is also a CSV file.
 */

/** What the person asked for: the first and the last day, both included. */
export type AskedRange = { from: DateString | null; to: DateString | null };

const openRangeOf = (asked: AskedRange): OpenRange => ({
  from: asked.from,
  to: asked.to ? addDays(asked.to, 1) : null,
});

/** The days a chart covers: an open start begins with the first record. */
function chartRange(
  range: OpenRange,
  first: DateString | undefined,
  today: DateString,
): DayRange {
  return {
    from: range.from ?? first ?? today,
    to: range.to ?? addDays(today, 1),
  };
}

const minutesBetween = (from: Date | null, to: Date | null) =>
  from && to
    ? Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000))
    : 0;

/* ---------- Revenue by customer ---------- */

export async function revenueReport(
  context: AppContext,
  companyId: string,
  asked: AskedRange,
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const range = openRangeOf(asked);
  const rows = await invoicesIssued(db, companyId, range);
  const paid = await paidOf(
    db,
    rows.map((row) => row.id),
  );
  const byCustomer = new Map<
    string,
    {
      customerId: string;
      customer: string;
      invoices: number;
      jobs: number;
      subtotalCents: number;
      taxCents: number;
      totalCents: number;
      paidCents: number;
      owedCents: number;
    }
  >();
  let paidCents = 0;
  for (const row of rows) {
    const received = Math.min(paid.get(row.id)?.paidCents ?? 0, row.totalCents);
    paidCents += received;
    const line = byCustomer.get(row.customerId) ?? {
      customerId: row.customerId,
      customer: row.customer,
      invoices: 0,
      jobs: 0,
      subtotalCents: 0,
      taxCents: 0,
      totalCents: 0,
      paidCents: 0,
      owedCents: 0,
    };
    line.invoices += 1;
    line.jobs += row.jobs;
    line.subtotalCents += row.subtotalCents;
    line.taxCents += row.taxCents;
    line.totalCents += row.totalCents;
    line.paidCents += received;
    line.owedCents += row.totalCents - received;
    byCustomer.set(row.customerId, line);
  }
  const buckets = bucketsOf(chartRange(range, rows[0]?.issuedOn, today));
  const columns = buckets.map((bucket) => ({ ...bucket, cents: 0, jobs: 0 }));
  for (const row of rows) {
    const column = columns[bucketIndex(buckets, row.issuedOn)];
    if (!column) continue;
    column.cents += row.subtotalCents;
    column.jobs += row.jobs;
  }
  const revenue = revenueOf(rows);
  const totalCents = rows.reduce((sum, row) => sum + row.totalCents, 0);
  return {
    range: asked,
    today,
    totals: {
      invoices: rows.length,
      jobs: revenue.jobs,
      subtotalCents: revenue.cents,
      taxCents: rows.reduce((sum, row) => sum + row.taxCents, 0),
      totalCents,
      paidCents,
      owedCents: totalCents - paidCents,
      averageCents: revenue.averageCents,
    },
    customers: [...byCustomer.values()].sort(
      (a, b) =>
        b.subtotalCents - a.subtotalCents ||
        a.customer.localeCompare(b.customer),
    ),
    chart: columns,
  };
}

/* ---------- Gallons and disposal ---------- */

async function disposedLoads(
  executor: Executor,
  companyId: string,
  range: OpenRange,
) {
  const rows = await executor
    .select({
      id: truckLoads.id,
      number: truckLoads.number,
      status: truckLoads.status,
      truck: trucks.name,
      disposedOn: disposalReports.disposedOn,
      ticketNumber: disposalReports.ticketNumber,
      receivedGallons: disposalReports.gallonsReceived,
      collectedGallons: sql<number>`(select coalesce(sum(${loadPickups.gallons}), 0)
        from ${loadPickups} where ${loadPickups.loadId} = ${truckLoads.id})::int`,
      jobs: sql<number>`(select count(${loadPickups.jobId})
        from ${loadPickups} where ${loadPickups.loadId} = ${truckLoads.id})::int`,
    })
    .from(disposalReports)
    .innerJoin(truckLoads, eq(truckLoads.id, disposalReports.loadId))
    .innerJoin(trucks, eq(trucks.id, truckLoads.truckId))
    .where(
      and(
        eq(disposalReports.companyId, companyId),
        isNotNull(disposalReports.recordedAt),
        range.from ? gte(disposalReports.disposedOn, range.from) : undefined,
        range.to ? lt(disposalReports.disposedOn, range.to) : undefined,
      ),
    )
    .orderBy(asc(disposalReports.disposedOn), asc(truckLoads.number));
  return rows.map((row) => {
    const received = row.receivedGallons ?? 0;
    return {
      id: row.id,
      label: loadLabel(row.number),
      status: row.status,
      truck: row.truck,
      // Recorded disposals always have their day: the database checks it.
      disposedOn: row.disposedOn ?? "",
      ticketNumber: row.ticketNumber,
      jobs: row.jobs,
      collectedGallons: row.collectedGallons,
      receivedGallons: received,
      gapGallons: gallonGap(row.collectedGallons, received) ?? 0,
    };
  });
}

export async function gallonsReport(
  context: AppContext,
  companyId: string,
  asked: AskedRange,
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const range = openRangeOf(asked);
  const [days, loads, onTrucks] = await Promise.all([
    gallonsByDay(db, companyId, company.timeZone, range),
    disposedLoads(db, companyId, range),
    gallonsOnTrucks(db, companyId),
  ]);
  const buckets = bucketsOf(chartRange(range, days[0]?.date, today));
  const columns = buckets.map((bucket) => ({ ...bucket, gallons: 0, jobs: 0 }));
  for (const day of days) {
    const column = columns[bucketIndex(buckets, day.date)];
    if (!column) continue;
    column.gallons += day.gallons;
    column.jobs += day.jobs;
  }
  const collected = days.reduce((sum, day) => sum + day.gallons, 0);
  const jobs = days.reduce((sum, day) => sum + day.jobs, 0);
  return {
    range: asked,
    today,
    totals: {
      collectedGallons: collected,
      jobs,
      averageGallons: jobs > 0 ? Math.round(collected / jobs) : null,
      loads: loads.length,
      /** Received at the facility, by the disposal reports. */
      disposedGallons: loads.reduce(
        (sum, load) => sum + load.receivedGallons,
        0,
      ),
      /** Collected on those loads minus received: above zero is short. */
      gapGallons: loads.reduce((sum, load) => sum + load.gapGallons, 0),
      onTrucksGallons: onTrucks,
    },
    chart: columns,
    loads,
  };
}

/* ---------- Technicians: jobs and hours ---------- */

export async function technicianReport(
  context: AppContext,
  companyId: string,
  asked: AskedRange,
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const range = openRangeOf(asked);
  const { timeZone } = company;
  const startsIn = and(
    eq(bookings.companyId, companyId),
    range.from
      ? gte(bookings.startsAt, startOfDay(range.from, timeZone))
      : undefined,
    range.to
      ? lt(bookings.startsAt, startOfDay(range.to, timeZone))
      : undefined,
  );
  const [visits, booked, handedBack, runs, technicians] = await Promise.all([
    db
      .select({
        technicianId: bookings.technicianId,
        startedAt: bookings.startedAt,
        finishedAt: bookings.finishedAt,
        gallons: serviceReports.totalGallons,
      })
      .from(bookings)
      .leftJoin(
        serviceReports,
        and(
          eq(serviceReports.jobId, bookings.jobId),
          ne(serviceReports.status, "in_progress"),
        ),
      )
      .where(
        and(startsIn, eq(bookings.kind, "visit"), eq(bookings.status, "done")),
      ),
    db
      .select({
        technicianId: bookings.technicianId,
        startsAt: bookings.startsAt,
        endsAt: bookings.endsAt,
      })
      .from(bookings)
      .where(
        and(
          startsIn,
          inArray(bookings.status, [
            "scheduled",
            "on_my_way",
            "on_site",
            "done",
          ]),
        ),
      ),
    db
      .select({ technicianId: handBacks.technicianId })
      .from(handBacks)
      .where(
        and(
          eq(handBacks.companyId, companyId),
          range.from
            ? gte(handBacks.createdAt, startOfDay(range.from, timeZone))
            : undefined,
          range.to
            ? lt(handBacks.createdAt, startOfDay(range.to, timeZone))
            : undefined,
        ),
      ),
    db
      .select({ takenBy: disposalReports.takenBy })
      .from(disposalReports)
      .where(
        and(
          eq(disposalReports.companyId, companyId),
          isNotNull(disposalReports.recordedAt),
          range.from ? gte(disposalReports.disposedOn, range.from) : undefined,
          range.to ? lt(disposalReports.disposedOn, range.to) : undefined,
        ),
      ),
    db
      .selectDistinct({ id: users.id })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .where(
        and(
          eq(users.companyId, companyId),
          worksInField,
          ne(users.status, "revoked"),
        ),
      ),
  ]);
  const ids = new Set<string>([
    ...technicians.map((row) => row.id),
    ...visits.map((row) => row.technicianId),
    ...booked.map((row) => row.technicianId),
    ...handedBack.map((row) => row.technicianId),
    ...runs.flatMap((row) => (row.takenBy ? [row.takenBy] : [])),
  ]);
  const people =
    ids.size === 0
      ? []
      : await db
          .select({ id: users.id, name: users.name, initials: users.initials })
          .from(users)
          .where(
            and(eq(users.companyId, companyId), inArray(users.id, [...ids])),
          );
  const rows = people
    .map((person) => {
      const own = visits.filter((row) => row.technicianId === person.id);
      return {
        id: person.id,
        name: person.name,
        initials: person.initials,
        visits: own.length,
        onSiteMinutes: own.reduce(
          (sum, row) => sum + minutesBetween(row.startedAt, row.finishedAt),
          0,
        ),
        bookedMinutes: booked
          .filter((row) => row.technicianId === person.id)
          .reduce(
            (sum, row) => sum + minutesBetween(row.startsAt, row.endsAt),
            0,
          ),
        gallons: own.reduce((sum, row) => sum + (row.gallons ?? 0), 0),
        handedBack: handedBack.filter((row) => row.technicianId === person.id)
          .length,
        disposalRuns: runs.filter((row) => row.takenBy === person.id).length,
      };
    })
    .sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name));
  const total = (
    key: Exclude<keyof (typeof rows)[number], "id" | "name" | "initials">,
  ) => rows.reduce((sum, row) => sum + row[key], 0);
  return {
    range: asked,
    today,
    totals: {
      visits: total("visits"),
      onSiteMinutes: total("onSiteMinutes"),
      bookedMinutes: total("bookedMinutes"),
      gallons: total("gallons"),
      handedBack: total("handedBack"),
      disposalRuns: total("disposalRuns"),
    },
    technicians: rows,
  };
}

/* ---------- Unpaid invoices ---------- */

export const AGES = ["not_due", "1_30", "31_60", "61_90", "over_90"] as const;
export type Age = (typeof AGES)[number];

export function ageOf(daysLate: number): Age {
  if (daysLate <= 0) return "not_due";
  if (daysLate <= 30) return "1_30";
  if (daysLate <= 60) return "31_60";
  if (daysLate <= 90) return "61_90";
  return "over_90";
}

export async function receivablesReport(
  context: AppContext,
  companyId: string,
  asked: AskedRange,
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const rows = (
    await unpaidInvoices(db, companyId, today, openRangeOf(asked))
  ).map((row) => {
    const daysLate =
      row.state === "overdue" && row.dueOn ? daysBetween(row.dueOn, today) : 0;
    return {
      id: row.id,
      label: row.label,
      customerId: row.customerId,
      customer: row.customer,
      place: row.place,
      issuedOn: row.issuedOn,
      dueOn: row.dueOn,
      state: row.state,
      stateText: row.stateText,
      onItsWay: row.onItsWay,
      daysLate,
      age: ageOf(daysLate),
      totalCents: row.totalCents,
      paidCents: row.paidCents,
      balanceCents: row.balanceCents,
    };
  });
  const overdue = rows.filter((row) => row.daysLate > 0);
  return {
    range: asked,
    today,
    totals: {
      cents: rows.reduce((sum, row) => sum + row.balanceCents, 0),
      count: rows.length,
      overdueCents: overdue.reduce((sum, row) => sum + row.balanceCents, 0),
      overdueCount: overdue.length,
    },
    aging: AGES.map((age) => {
      const own = rows.filter((row) => row.age === age);
      return {
        age,
        cents: own.reduce((sum, row) => sum + row.balanceCents, 0),
        count: own.length,
      };
    }),
    invoices: rows,
  };
}

/* ---------- The CSV files ---------- */

/** Dollars as a number, so a spreadsheet can add them up. */
const dollars = (cents: number) => cents / 100;
const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

const AGE_WORDS: Record<Age, string> = {
  not_due: "Not due yet",
  "1_30": "1 to 30 days late",
  "31_60": "31 to 60 days late",
  "61_90": "61 to 90 days late",
  over_90: "Over 90 days late",
};

export const revenueCsv = (report: Awaited<ReturnType<typeof revenueReport>>) =>
  csvFile(
    [
      "Customer",
      "Invoices",
      "Jobs",
      "Before tax",
      "Tax",
      "Total",
      "Paid",
      "Owed",
    ],
    report.customers.map((row) => [
      row.customer,
      row.invoices,
      row.jobs,
      dollars(row.subtotalCents),
      dollars(row.taxCents),
      dollars(row.totalCents),
      dollars(row.paidCents),
      dollars(row.owedCents),
    ]),
  );

export const gallonsCsv = (report: Awaited<ReturnType<typeof gallonsReport>>) =>
  csvFile(
    [
      "Load",
      "Truck",
      "Disposed on",
      "Ticket",
      "Jobs",
      "Collected gallons",
      "Received gallons",
      "Difference",
      "Status",
    ],
    report.loads.map((row) => [
      row.label,
      row.truck,
      row.disposedOn,
      row.ticketNumber,
      row.jobs,
      row.collectedGallons,
      row.receivedGallons,
      row.gapGallons,
      row.status === "closed" ? "Closed" : "To close",
    ]),
  );

export const techniciansCsv = (
  report: Awaited<ReturnType<typeof technicianReport>>,
) =>
  csvFile(
    [
      "Technician",
      "Visits done",
      "Hours on site",
      "Hours booked",
      "Gallons",
      "Handed back",
      "Disposal runs",
    ],
    report.technicians.map((row) => [
      row.name,
      row.visits,
      hours(row.onSiteMinutes),
      hours(row.bookedMinutes),
      row.gallons,
      row.handedBack,
      row.disposalRuns,
    ]),
  );

export const receivablesCsv = (
  report: Awaited<ReturnType<typeof receivablesReport>>,
) =>
  csvFile(
    [
      "Invoice",
      "Customer",
      "Location",
      "Sent",
      "Due",
      "Days late",
      "Age",
      "Total",
      "Paid",
      "Owed",
    ],
    report.invoices.map((row) => [
      row.label,
      row.customer,
      row.place,
      row.issuedOn,
      row.dueOn,
      row.daysLate,
      AGE_WORDS[row.age],
      dollars(row.totalCents),
      dollars(row.paidCents),
      dollars(row.balanceCents),
    ]),
  );

/** "revenue-by-customer-2026-12-01-to-2026-12-31.csv". */
export function csvName(base: string, asked: AskedRange): string {
  if (asked.from && asked.to) return `${base}-${asked.from}-to-${asked.to}.csv`;
  if (asked.from) return `${base}-from-${asked.from}.csv`;
  if (asked.to) return `${base}-to-${asked.to}.csv`;
  return `${base}.csv`;
}
