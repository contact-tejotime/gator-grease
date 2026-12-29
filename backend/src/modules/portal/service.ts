import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  bookings,
  contracts,
  invoiceJobs,
  invoices,
  jobs,
  locations,
  manifests,
  quotes,
  serviceReports,
  serviceRequests,
  timeOffers,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { daysBetween, localDate, type DateString } from "../../lib/dates.ts";
import { ApiError, notFound } from "../../lib/errors.ts";
import { customerContact, loadCompany, todayOf } from "../company/company.ts";
import { requireCustomer } from "../customers/service.ts";
import { readStored } from "../files/stored.ts";
import { invoiceLabel, reportOpen } from "../invoices/rules.ts";
import { readInvoicePdf } from "../invoices/service.ts";
import { paidOf, summarize, type InvoiceSummary } from "../invoices/summary.ts";
import { linesOf } from "../jobs/service.ts";
import { frequencyLabel } from "../jobs/words.ts";
import { createRecordLink } from "../links/service.ts";
import { readManifestPdf } from "../loads/manifests.ts";
import { manifestLabel } from "../loads/rules.ts";
import { cardView, savedCardOf } from "../online/summary.ts";
import { totalsOf } from "../pricing/rules.ts";
import { storeReportPdf } from "../reports/service.ts";
import { chooseOfferOf, readOffersOf } from "../scheduling/offers.ts";

/*
 * Module 8: the customer portal. A customer login reads only its own
 * customer's locations, visits, quotes, invoices and documents. An admin may
 * look at it "as the customer": they read the same, and change nothing.
 */

/** The customer of a portal login. */
export function ownCustomer(user: CurrentUser): string {
  if (!user.customerId) {
    throw new ApiError(
      403,
      "no_customer",
      "This login is not linked to a customer. Ask the office.",
    );
  }
  return user.customerId;
}

/** An admin looking at a customer's portal changes nothing. */
export function refuseReadOnly(user: CurrentUser): void {
  if (user.readOnly) {
    throw new ApiError(
      403,
      "read_only",
      "You are looking at the customer's portal: nothing can be changed here.",
    );
  }
}

const OPEN_BOOKING = ["scheduled", "on_my_way", "on_site"] as const;
const OPEN_STATES = new Set(["due", "overdue", "part_paid"]);
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

async function requireOwnJob(
  executor: Executor,
  user: CurrentUser,
  jobId: string,
) {
  const [job] = await executor
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.companyId, user.companyId),
        eq(jobs.customerId, ownCustomer(user)),
        eq(jobs.id, jobId),
      ),
    );
  if (!job) throw notFound("This visit is not on your account.");
  return job;
}

async function requireOwnInvoice(
  executor: Executor,
  user: CurrentUser,
  invoiceId: string,
) {
  const [invoice] = await executor
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.companyId, user.companyId),
        eq(invoices.customerId, ownCustomer(user)),
        eq(invoices.id, invoiceId),
      ),
    );
  // A draft is still with the office: the customer has not seen it.
  if (!invoice || invoice.status === "draft") {
    throw notFound("This invoice is not on your account.");
  }
  return invoice;
}

/** Sent and void invoices of the customer, with what is paid. */
async function invoicesOf(
  executor: Executor,
  companyId: string,
  customerId: string,
  today: DateString,
) {
  const rows = await executor
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.companyId, companyId),
        eq(invoices.customerId, customerId),
        inArray(invoices.status, ["sent", "void"]),
      ),
    )
    .orderBy(desc(invoices.issuedOn), desc(invoices.number));
  const paid = await paidOf(
    executor,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    row,
    summary: summarize(row, paid.get(row.id), today),
  }));
}

/* ---------- The overview ---------- */

export type LocationStatus =
  "today" | "booked" | "overdue" | "on_schedule" | "none";

export async function readOverview(context: AppContext, user: CurrentUser) {
  const { db } = context;
  const { companyId } = user;
  const customerId = ownCustomer(user);
  const company = await loadCompany(db, companyId);
  const customer = await requireCustomer(db, companyId, customerId);
  const today = todayOf(context, company);
  const mine = and(
    eq(jobs.companyId, companyId),
    eq(jobs.customerId, customerId),
  );

  const [places, visits, deals, repeating, offered, billed, pending, asked] =
    await Promise.all([
      db
        .select({
          id: locations.id,
          name: locations.name,
          address: locations.address,
          city: locations.city,
        })
        .from(locations)
        .where(
          and(
            eq(locations.companyId, companyId),
            eq(locations.customerId, customerId),
            isNull(locations.archivedAt),
          ),
        )
        .orderBy(asc(locations.createdAt)),
      db
        .select({
          jobId: jobs.id,
          locationId: jobs.locationId,
          startsAt: bookings.startsAt,
          status: bookings.status,
          arrivesAt: bookings.arrivesAt,
          technician: users.name,
        })
        .from(bookings)
        .innerJoin(jobs, eq(jobs.id, bookings.jobId))
        .innerJoin(users, eq(users.id, bookings.technicianId))
        .where(and(mine, inArray(bookings.status, [...OPEN_BOOKING])))
        .orderBy(asc(bookings.startsAt)),
      db
        .select()
        .from(contracts)
        .where(
          and(
            eq(contracts.companyId, companyId),
            eq(contracts.customerId, customerId),
            isNull(contracts.endedAt),
          ),
        ),
      db
        .select({ locationId: jobs.locationId, frequency: jobs.frequency })
        .from(jobs)
        .where(and(mine, sql`${jobs.frequency} is not null`))
        .orderBy(desc(jobs.createdAt)),
      db
        .select({
          jobId: timeOffers.jobId,
          number: jobs.number,
          locationId: jobs.locationId,
          count: sql<number>`count(*)::int`,
        })
        .from(timeOffers)
        .innerJoin(jobs, eq(jobs.id, timeOffers.jobId))
        .where(
          and(
            mine,
            eq(timeOffers.status, "offered"),
            eq(jobs.status, "work_order"),
          ),
        )
        .groupBy(timeOffers.jobId, jobs.number, jobs.locationId),
      invoicesOf(db, companyId, customerId, today),
      db
        .select({
          jobId: jobs.id,
          number: jobs.number,
          locationId: jobs.locationId,
          taxRateBasisPoints: jobs.taxRateBasisPoints,
        })
        .from(quotes)
        .innerJoin(jobs, eq(jobs.id, quotes.jobId))
        .where(and(mine, eq(jobs.status, "quote"), isNull(quotes.acceptedAt)))
        .orderBy(desc(quotes.sentAt)),
      db
        .select({
          id: serviceRequests.id,
          locationId: serviceRequests.locationId,
          note: serviceRequests.note,
          urgent: serviceRequests.urgent,
          status: serviceRequests.status,
          createdAt: serviceRequests.createdAt,
          closedReason: serviceRequests.closedReason,
          jobNumber: jobs.number,
        })
        .from(serviceRequests)
        .leftJoin(jobs, eq(jobs.id, serviceRequests.jobId))
        .where(
          and(
            eq(serviceRequests.companyId, companyId),
            eq(serviceRequests.customerId, customerId),
          ),
        )
        .orderBy(desc(serviceRequests.createdAt))
        .limit(5),
    ]);

  const placeName = (id: string) =>
    places.find((place) => place.id === id)?.name ?? "";
  const booked = new Set(visits.map((visit) => visit.jobId));
  const waiting = offered.filter((offer) => !booked.has(offer.jobId));

  const cards = places.map((place) => {
    const next = visits.find((visit) => visit.locationId === place.id) ?? null;
    const contract = deals.find((deal) => deal.locationId === place.id);
    const frequency =
      contract?.frequency ??
      repeating.find((job) => job.locationId === place.id)?.frequency ??
      null;
    let status: LocationStatus = "none";
    let dueOn: DateString | null = null;
    if (next) {
      status =
        localDate(next.startsAt, company.timeZone) === today
          ? "today"
          : "booked";
    } else if (contract) {
      dueOn = contract.nextVisitOn;
      status = contract.nextVisitOn < today ? "overdue" : "on_schedule";
    }
    return {
      ...place,
      frequency: frequency ? frequencyLabel(frequency) : null,
      status,
      dueOn,
      daysLate: status === "overdue" && dueOn ? daysBetween(dueOn, today) : 0,
      next: next && {
        startsAt: next.startsAt,
        status: next.status,
        arrivesAt: next.arrivesAt,
        technician: firstName(next.technician),
      },
    };
  });

  const quoteTotals = await Promise.all(
    pending.map(async (quote) => ({
      ...quote,
      totalCents: totalsOf(
        await linesOf(db, quote.jobId),
        quote.taxRateBasisPoints,
      ).totalCents,
    })),
  );

  const todo = [
    ...waiting.map((offer) => ({
      kind: "times" as const,
      key: `times-${offer.jobId}`,
      jobId: offer.jobId,
      number: offer.number,
      location: placeName(offer.locationId),
      count: offer.count,
    })),
    ...cards
      .filter(
        (card) =>
          card.status === "overdue" &&
          !waiting.some((offer) => offer.locationId === card.id),
      )
      .map((card) => ({
        kind: "overdue" as const,
        key: `overdue-${card.id}`,
        locationId: card.id,
        location: card.name,
        daysLate: card.daysLate,
      })),
    ...billed
      .filter(
        ({ summary }) => OPEN_STATES.has(summary.state) && !summary.onItsWay,
      )
      .sort(
        (a, b) =>
          Number(b.summary.state === "overdue") -
          Number(a.summary.state === "overdue"),
      )
      .map(({ summary }) => ({
        kind: "invoice" as const,
        key: `invoice-${summary.id}`,
        invoiceId: summary.id,
        label: summary.label,
        balanceCents: summary.balanceCents,
        state: summary.state,
        stateText: summary.stateText,
      })),
    ...quoteTotals.map((quote) => ({
      kind: "quote" as const,
      key: `quote-${quote.jobId}`,
      jobId: quote.jobId,
      number: quote.number,
      location: placeName(quote.locationId),
      totalCents: quote.totalCents,
    })),
  ];

  return {
    today,
    readOnly: user.readOnly,
    customer: { id: customer.id, name: customer.name },
    company: customerContact(company),
    locations: cards,
    todo,
    requests: asked.map((request) => ({
      ...request,
      location: placeName(request.locationId),
    })),
  };
}

/* ---------- Quotes ---------- */

export async function listPortalQuotes(context: AppContext, user: CurrentUser) {
  const { db } = context;
  const customerId = ownCustomer(user);
  const rows = await db
    .select({
      jobId: jobs.id,
      number: jobs.number,
      status: jobs.status,
      description: jobs.description,
      frequency: jobs.frequency,
      taxRateBasisPoints: jobs.taxRateBasisPoints,
      location: locations.name,
      sentAt: quotes.sentAt,
      acceptedAt: quotes.acceptedAt,
      acceptedName: quotes.acceptedName,
    })
    .from(quotes)
    .innerJoin(jobs, eq(jobs.id, quotes.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .where(
      and(eq(jobs.companyId, user.companyId), eq(jobs.customerId, customerId)),
    )
    .orderBy(desc(quotes.sentAt))
    .limit(30);
  return {
    readOnly: user.readOnly,
    quotes: await Promise.all(
      rows.map(async ({ taxRateBasisPoints, frequency, ...row }) => ({
        ...row,
        frequency: frequency ? frequencyLabel(frequency) : null,
        totalCents: totalsOf(await linesOf(db, row.jobId), taxRateBasisPoints)
          .totalCents,
        state: row.acceptedAt
          ? ("accepted" as const)
          : row.status === "quote"
            ? ("open" as const)
            : ("closed" as const),
      })),
    ),
  };
}

/** The quote page, through a fresh private link. Not while looking on. */
export async function openPortalQuote(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
): Promise<string> {
  refuseReadOnly(user);
  const job = await requireOwnJob(context.db, user, jobId);
  const [quote] = await context.db
    .select({ id: quotes.id })
    .from(quotes)
    .where(eq(quotes.jobId, job.id));
  if (!quote) throw notFound("This visit has no quote.");
  return createRecordLink(context, context.db, {
    companyId: user.companyId,
    purpose: "quote",
    recordId: job.id,
  });
}

/* ---------- Invoices ---------- */

export async function listPortalInvoices(
  context: AppContext,
  user: CurrentUser,
) {
  const { db } = context;
  const customerId = ownCustomer(user);
  const company = await loadCompany(db, user.companyId);
  const today = todayOf(context, company);
  const rows = await invoicesOf(db, user.companyId, customerId, today);
  const placeIds = [
    ...new Set(
      rows.flatMap(({ row }) => (row.locationId ? [row.locationId] : [])),
    ),
  ];
  const places =
    placeIds.length === 0
      ? []
      : await db
          .select({ id: locations.id, name: locations.name })
          .from(locations)
          .where(inArray(locations.id, placeIds));
  // Money that is on its way is not asked for again.
  const open = rows.filter(
    ({ summary }) => OPEN_STATES.has(summary.state) && !summary.onItsWay,
  );
  const card = context.stripe
    ? await savedCardOf(db, customerId, context.stripe.live)
    : null;
  return {
    today,
    readOnly: user.readOnly,
    savedCard: card && cardView(card),
    totals: {
      openCents: open.reduce(
        (sum, { summary }) => sum + summary.balanceCents,
        0,
      ),
      openCount: open.length,
      overdueCount: open.filter(({ summary }) => summary.state === "overdue")
        .length,
    },
    invoices: rows.map(({ row, summary }) => ({
      ...portalSummary(summary),
      place: row.locationId
        ? (places.find((place) => place.id === row.locationId)?.name ?? null)
        : null,
      combined: row.locationId === null,
    })),
  };
}

const portalSummary = (summary: InvoiceSummary) => ({
  id: summary.id,
  label: summary.label,
  state: summary.state,
  stateText: summary.stateText,
  totalCents: summary.totalCents,
  paidCents: summary.paidCents,
  refundedCents: summary.refundedCents,
  balanceCents: summary.balanceCents,
  onItsWay: summary.onItsWay,
  issuedOn: summary.issuedOn,
  dueOn: summary.dueOn,
});

/** The invoice page, through a fresh private link. It changes nothing. */
export async function openPortalInvoice(
  context: AppContext,
  user: CurrentUser,
  invoiceId: string,
): Promise<string> {
  const invoice = await requireOwnInvoice(context.db, user, invoiceId);
  return createRecordLink(context, context.db, {
    companyId: user.companyId,
    purpose: "invoice",
    recordId: invoice.id,
  });
}

export async function readPortalInvoicePdf(
  context: AppContext,
  user: CurrentUser,
  invoiceId: string,
) {
  const invoice = await requireOwnInvoice(context.db, user, invoiceId);
  return readInvoicePdf(context, user.companyId, invoice.id);
}

/* ---------- History and documents ---------- */

export async function listPortalHistory(
  context: AppContext,
  user: CurrentUser,
) {
  const { db } = context;
  const customerId = ownCustomer(user);
  const company = await loadCompany(db, user.companyId);
  const today = todayOf(context, company);
  const done = await db
    .select({
      jobId: jobs.id,
      number: jobs.number,
      closedAt: jobs.closedAt,
      location: locations.name,
      reportStatus: serviceReports.status,
      gallons: serviceReports.totalGallons,
      manifestStatus: manifests.status,
      manifestNumber: manifests.number,
    })
    .from(jobs)
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(serviceReports, eq(serviceReports.jobId, jobs.id))
    .leftJoin(manifests, eq(manifests.jobId, jobs.id))
    .where(
      and(
        eq(jobs.companyId, user.companyId),
        eq(jobs.customerId, customerId),
        eq(jobs.status, "completed"),
      ),
    )
    .orderBy(desc(jobs.closedAt))
    .limit(60);
  const jobIds = done.map((row) => row.jobId);
  const [finished, billed] = await Promise.all([
    jobIds.length === 0
      ? []
      : db
          .select({ jobId: bookings.jobId, finishedAt: bookings.finishedAt })
          .from(bookings)
          .where(
            and(inArray(bookings.jobId, jobIds), eq(bookings.status, "done")),
          ),
    jobIds.length === 0
      ? []
      : db
          .select({ jobId: invoiceJobs.jobId, invoice: invoices })
          .from(invoiceJobs)
          .innerJoin(invoices, eq(invoices.id, invoiceJobs.invoiceId))
          .where(
            and(inArray(invoiceJobs.jobId, jobIds), eq(invoiceJobs.live, true)),
          ),
  ]);
  const paid = await paidOf(
    db,
    billed.map((row) => row.invoice.id),
  );
  return {
    readOnly: user.readOnly,
    visits: done.map((row) => {
      const visit = finished.find((item) => item.jobId === row.jobId);
      const moment = visit?.finishedAt ?? row.closedAt;
      const bill = billed.find((item) => item.jobId === row.jobId)?.invoice;
      const summary =
        bill && bill.status !== "draft"
          ? summarize(bill, paid.get(bill.id), today)
          : null;
      const released = reportOpen(
        summary?.state ?? null,
        row.reportStatus,
        company.holdReportUntilPaid,
      );
      return {
        jobId: row.jobId,
        number: row.number,
        servedOn: moment ? localDate(moment, company.timeZone) : null,
        location: row.location,
        gallons: row.gallons,
        report: released
          ? ("ready" as const)
          : row.reportStatus === "held" || row.reportStatus === "sent"
            ? ("held" as const)
            : ("none" as const),
        manifest:
          row.manifestStatus === "sent"
            ? ("ready" as const)
            : row.manifestStatus
              ? ("waiting" as const)
              : ("none" as const),
        manifestLabel:
          row.manifestNumber === null
            ? null
            : manifestLabel(row.manifestNumber),
        invoice: summary && {
          id: summary.id,
          label: invoiceLabel(summary.number),
          state: summary.state,
        },
      };
    }),
  };
}

/** The service report PDF: only once it is released to the customer. */
export async function readPortalReport(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
): Promise<{ name: string; data: Buffer }> {
  const { db } = context;
  const job = await requireOwnJob(db, user, jobId);
  const company = await loadCompany(db, user.companyId);
  const [report] = await db
    .select({ status: serviceReports.status })
    .from(serviceReports)
    .where(eq(serviceReports.jobId, job.id));
  const [bill] = await db
    .select({ invoice: invoices })
    .from(invoiceJobs)
    .innerJoin(invoices, eq(invoices.id, invoiceJobs.invoiceId))
    .where(and(eq(invoiceJobs.jobId, job.id), eq(invoiceJobs.live, true)));
  const state = bill
    ? summarize(
        bill.invoice,
        (await paidOf(db, [bill.invoice.id])).get(bill.invoice.id),
        todayOf(context, company),
      ).state
    : null;
  if (!reportOpen(state, report?.status ?? null, company.holdReportUntilPaid)) {
    throw new ApiError(
      404,
      "report_held",
      "The service report is yours as soon as the invoice is paid in full.",
    );
  }
  const fileId = await storeReportPdf(context, user.companyId, job.id);
  const stored = fileId ? await readStored(context, fileId) : null;
  if (!stored) throw notFound("This service report is not ready.");
  return { name: `Service report, job ${job.number}.pdf`, data: stored.data };
}

/** The state's manifest, once it is sent: the copy kept as sent. */
export async function readPortalManifest(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
): Promise<{ name: string; data: Buffer }> {
  const job = await requireOwnJob(context.db, user, jobId);
  const [manifest] = await context.db
    .select({ id: manifests.id, status: manifests.status })
    .from(manifests)
    .where(eq(manifests.jobId, job.id));
  if (manifest?.status !== "sent") {
    throw new ApiError(
      404,
      "manifest_not_sent",
      "The manifest is ready once the truck is emptied at the disposal facility.",
    );
  }
  return readManifestPdf(context, user, manifest.id);
}

/* ---------- Times offered ---------- */

export async function readPortalTimes(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
) {
  const job = await requireOwnJob(context.db, user, jobId);
  return {
    readOnly: user.readOnly,
    ...(await readOffersOf(context, user.companyId, job.id)),
  };
}

export async function choosePortalTime(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  offerId: string,
): Promise<void> {
  refuseReadOnly(user);
  const job = await requireOwnJob(context.db, user, jobId);
  await chooseOfferOf(context, user.companyId, job.id, offerId, {
    name: user.name,
  });
}
