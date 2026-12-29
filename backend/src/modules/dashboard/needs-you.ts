import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  customers,
  disposalReports,
  invoiceJobs,
  invoices,
  jobLines,
  jobs,
  loadPickups,
  locations,
  manifests,
  onlinePayments,
  quotes,
  serviceReports,
  truckLoads,
  trucks,
} from "../../db/schema/index.ts";
import { daysBetween, type DateString } from "../../lib/dates.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { summarizeContracts } from "../contracts/summary.ts";
import { invoiceLabel } from "../invoices/rules.ts";
import { paidOf, summarize } from "../invoices/summary.ts";
import { gallonGap, loadLabel } from "../loads/rules.ts";
import { totalsOf } from "../pricing/rules.ts";
import {
  countDueContracts,
  listHandedBack,
  listToSchedule,
} from "../scheduling/bookings.ts";
import { unpaidInvoices } from "./figures.ts";

/*
 * "Needs you today" on the dashboard: work that waits for the office, one
 * line for each kind, the most pressing thing of that kind named. Each line
 * opens the page where the work is done.
 */

export type NeedsYouItem =
  | {
      kind: "online_payment_problem";
      count: number;
      /** The oldest one. */
      payment: {
        invoiceId: string;
        label: string;
        customer: string;
        problem: string;
      };
    }
  | {
      kind: "invoice_overdue";
      count: number;
      cents: number;
      /** The one overdue longest. */
      invoice: {
        id: string;
        label: string;
        customer: string;
        balanceCents: number;
        issuedOn: DateString | null;
        dueOn: DateString | null;
        daysOverdue: number;
        reportsHeld: number;
      };
    }
  | {
      kind: "manifests_to_send";
      count: number;
      /** The nearest deadline. Below zero once it has passed. */
      dueOn: DateString | null;
      daysLeft: number | null;
    }
  | {
      kind: "jobs_to_book";
      count: number;
      emergencies: number;
      handedBack: number;
      /** Contract visits due within two weeks that have no job yet. */
      dueContracts: number;
      /** The first few, emergencies first. */
      first: { number: number; place: string; emergency: boolean }[];
    }
  | {
      kind: "load_difference";
      count: number;
      load: {
        id: string;
        label: string;
        truck: string;
        collectedGallons: number;
        receivedGallons: number;
        gapGallons: number;
      };
    }
  | {
      kind: "reports_held";
      /** Jobs whose report still waits, on invoices paid in full. */
      count: number;
      invoices: number;
      invoice: { id: string; label: string; customer: string };
    }
  | {
      kind: "contracts_renewing";
      count: number;
      yearlyCents: number;
      renewsOn: DateString;
    }
  | {
      kind: "quotes_waiting";
      count: number;
      cents: number;
      oldest: {
        jobId: string;
        number: number;
        place: string;
        sentAt: Date;
      };
    };

/** Online payments a person must look at: paid twice, a dispute, a lost refund. */
async function onlineProblems(
  executor: Executor,
  companyId: string,
): Promise<NeedsYouItem | null> {
  const rows = await executor
    .select({
      invoiceId: onlinePayments.invoiceId,
      problem: onlinePayments.problem,
      number: invoices.number,
      customer: customers.name,
    })
    .from(onlinePayments)
    .innerJoin(invoices, eq(invoices.id, onlinePayments.invoiceId))
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(
      and(
        eq(onlinePayments.companyId, companyId),
        isNotNull(onlinePayments.problem),
      ),
    )
    .orderBy(asc(onlinePayments.createdAt));
  const first = rows[0];
  if (!first?.problem) return null;
  return {
    kind: "online_payment_problem",
    count: rows.length,
    payment: {
      invoiceId: first.invoiceId,
      label: invoiceLabel(first.number),
      customer: first.customer,
      problem: first.problem,
    },
  };
}

async function overdueInvoices(
  executor: Executor,
  companyId: string,
  today: DateString,
): Promise<NeedsYouItem | null> {
  const overdue = (await unpaidInvoices(executor, companyId, today)).filter(
    (row) => row.state === "overdue",
  );
  const first = overdue[0];
  if (!first) return null;
  return {
    kind: "invoice_overdue",
    count: overdue.length,
    cents: overdue.reduce((sum, row) => sum + row.balanceCents, 0),
    invoice: {
      id: first.id,
      label: first.label,
      customer: first.customer,
      balanceCents: first.balanceCents,
      issuedOn: first.issuedOn,
      dueOn: first.dueOn,
      daysOverdue: first.dueOn ? daysBetween(first.dueOn, today) : 0,
      reportsHeld: first.reportsHeld,
    },
  };
}

async function manifestsToSend(
  executor: Executor,
  companyId: string,
  today: DateString,
): Promise<NeedsYouItem | null> {
  const rows = await executor
    .select({ dueOn: manifests.dueOn })
    .from(manifests)
    .where(
      and(
        eq(manifests.companyId, companyId),
        eq(manifests.status, "ready_to_send"),
      ),
    )
    .orderBy(sql`${manifests.dueOn} asc nulls last`);
  if (rows.length === 0) return null;
  const dueOn = rows[0]?.dueOn ?? null;
  return {
    kind: "manifests_to_send",
    count: rows.length,
    dueOn,
    daysLeft: dueOn ? daysBetween(today, dueOn) : null,
  };
}

/**
 * Jobs waiting for a time, as the dispatch page lists them: work orders not
 * on the board, and jobs a technician handed back. A job held in a queue
 * waits on purpose until its date, so it is left out.
 */
export async function waitingForTime(
  executor: Executor,
  companyId: string,
  today: DateString,
) {
  const [waiting, handedBack] = await Promise.all([
    listToSchedule(executor, companyId),
    listHandedBack(executor, companyId),
  ]);
  return {
    free: waiting.filter((job) => !job.holdUntil || job.holdUntil <= today),
    handedBack,
  };
}

async function jobsToBook(
  executor: Executor,
  companyId: string,
  today: DateString,
): Promise<NeedsYouItem | null> {
  const [{ free, handedBack }, dueContracts] = await Promise.all([
    waitingForTime(executor, companyId, today),
    countDueContracts(executor, companyId, today),
  ]);
  const count = free.length + handedBack.length;
  if (count === 0 && dueContracts === 0) return null;
  const first = [
    ...free.map((job) => ({
      number: job.number,
      place: job.location,
      emergency: job.category === "emergency",
    })),
    ...handedBack.map((job) => ({
      number: job.number,
      place: job.location,
      emergency: false,
    })),
  ]
    .sort((a, b) => Number(b.emergency) - Number(a.emergency))
    .slice(0, 2);
  return {
    kind: "jobs_to_book",
    count,
    emergencies: free.filter((job) => job.category === "emergency").length,
    handedBack: handedBack.length,
    dueContracts,
    first,
  };
}

async function loadsWithDifference(
  executor: Executor,
  companyId: string,
): Promise<NeedsYouItem | null> {
  const rows = await executor
    .select({
      id: truckLoads.id,
      number: truckLoads.number,
      truck: trucks.name,
      received: disposalReports.gallonsReceived,
      collected: sql<number>`(select coalesce(sum(${loadPickups.gallons}), 0)
        from ${loadPickups} where ${loadPickups.loadId} = ${truckLoads.id})::int`,
    })
    .from(truckLoads)
    .innerJoin(trucks, eq(trucks.id, truckLoads.truckId))
    .innerJoin(disposalReports, eq(disposalReports.loadId, truckLoads.id))
    .where(
      and(
        eq(truckLoads.companyId, companyId),
        eq(truckLoads.status, "disposed"),
        isNotNull(disposalReports.recordedAt),
      ),
    )
    .orderBy(asc(truckLoads.number));
  const differing = rows.flatMap((row) => {
    const gap = gallonGap(row.collected, row.received);
    return gap ? [{ ...row, gap, received: row.received ?? 0 }] : [];
  });
  const first = differing[0];
  if (!first) return null;
  return {
    kind: "load_difference",
    count: differing.length,
    load: {
      id: first.id,
      label: loadLabel(first.number),
      truck: first.truck,
      collectedGallons: first.collected,
      receivedGallons: first.received,
      gapGallons: first.gap,
    },
  };
}

/** Invoices paid in full whose signed report still waits to be sent. */
async function reportsHeld(
  executor: Executor,
  companyId: string,
  today: DateString,
): Promise<NeedsYouItem | null> {
  const waiting = await executor
    .select({
      invoice: invoices,
      customer: customers.name,
      reports: sql<number>`count(*)::int`,
    })
    .from(invoices)
    .innerJoin(
      invoiceJobs,
      and(eq(invoiceJobs.invoiceId, invoices.id), eq(invoiceJobs.live, true)),
    )
    .innerJoin(
      serviceReports,
      and(
        eq(serviceReports.jobId, invoiceJobs.jobId),
        eq(serviceReports.status, "held"),
      ),
    )
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(eq(invoices.companyId, companyId), eq(invoices.status, "sent")))
    .groupBy(invoices.id, customers.name)
    .orderBy(asc(invoices.number));
  const paid = await paidOf(
    executor,
    waiting.map((row) => row.invoice.id),
  );
  const rows = waiting.filter(
    ({ invoice }) =>
      summarize(invoice, paid.get(invoice.id), today).state === "paid",
  );
  const first = rows[0];
  if (!first) return null;
  return {
    kind: "reports_held",
    count: rows.reduce((sum, row) => sum + row.reports, 0),
    invoices: rows.length,
    invoice: {
      id: first.invoice.id,
      label: invoiceLabel(first.invoice.number),
      customer: first.customer,
    },
  };
}

async function contractsRenewing(
  executor: Executor,
  companyId: string,
  today: DateString,
): Promise<NeedsYouItem | null> {
  const due = (await summarizeContracts(executor, companyId, today))
    .filter((row) => row.status === "renewal_due")
    .sort((a, b) => a.renewsOn.localeCompare(b.renewsOn));
  const first = due[0];
  if (!first) return null;
  return {
    kind: "contracts_renewing",
    count: due.length,
    yearlyCents: due.reduce((sum, row) => sum + row.yearlyCents, 0),
    renewsOn: first.renewsOn,
  };
}

/** Quotes sent and not answered yet, the oldest first. */
async function quotesWaiting(
  executor: Executor,
  companyId: string,
): Promise<NeedsYouItem | null> {
  const rows = await executor
    .select({
      jobId: jobs.id,
      number: jobs.number,
      place: locations.name,
      sentAt: quotes.sentAt,
      taxRateBasisPoints: jobs.taxRateBasisPoints,
      subtotalCents: sql<number>`(select coalesce(sum(${jobLines.quantity} * ${jobLines.unitPriceCents}), 0)
        from ${jobLines} where ${jobLines.jobId} = ${jobs.id})::int`,
    })
    .from(quotes)
    .innerJoin(jobs, eq(jobs.id, quotes.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .where(
      and(
        eq(quotes.companyId, companyId),
        eq(jobs.status, "quote"),
        isNull(quotes.acceptedAt),
      ),
    )
    .orderBy(asc(quotes.sentAt), asc(jobs.number));
  const oldest = rows[0];
  if (!oldest) return null;
  return {
    kind: "quotes_waiting",
    count: rows.length,
    cents: rows.reduce(
      (sum, row) =>
        sum +
        totalsOf(
          [{ quantity: 1, unitPriceCents: row.subtotalCents }],
          row.taxRateBasisPoints,
        ).totalCents,
      0,
    ),
    oldest: {
      jobId: oldest.jobId,
      number: oldest.number,
      place: oldest.place,
      sentAt: oldest.sentAt,
    },
  };
}

export async function readNeedsYou(context: AppContext, companyId: string) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const items = await Promise.all([
    onlineProblems(db, companyId),
    overdueInvoices(db, companyId, today),
    manifestsToSend(db, companyId, today),
    jobsToBook(db, companyId, today),
    loadsWithDifference(db, companyId),
    reportsHeld(db, companyId, today),
    contractsRenewing(db, companyId, today),
    quotesWaiting(db, companyId),
  ]);
  return {
    today,
    timeZone: company.timeZone,
    items: items.filter((item): item is NeedsYouItem => item !== null),
  };
}
