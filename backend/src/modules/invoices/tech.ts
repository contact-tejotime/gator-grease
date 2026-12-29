import { and, desc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { bookings, invoices, jobs, locations } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { localDate } from "../../lib/dates.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import type { Delivery } from "../jobs/notify.ts";
import { createRecordLink } from "../links/service.ts";
import { savedCardForInvoice } from "../online/summary.ts";
import { HOLD_MINUTES } from "./rules.ts";
import {
  canPayOnline,
  jobsOfInvoice,
  lockInvoice,
  recipientsOf,
  releaseHold,
  sendAfterPartPayment,
  takePayment,
  type Invoice,
} from "./service.ts";
import {
  liveInvoiceOfJob,
  paidOf,
  summarize,
  type InvoiceSummary,
} from "./summary.ts";

/*
 * "Take payment" on the technician's phone. The technician records money
 * they took on site: cash, a check, or a card on the company's own reader. Or
 * the customer pays on their own phone, with a code the technician shows. The
 * amount is shown only here.
 */

export const ON_SITE_METHODS = ["cash", "check", "card"] as const;
export type OnSiteMethod = (typeof ON_SITE_METHODS)[number];

/** The visit of this technician, finished today. */
async function ownFinishedVisit(
  context: AppContext,
  executor: Executor,
  user: CurrentUser,
  jobId: string,
  company: Company,
) {
  const [row] = await executor
    .select({
      booking: bookings,
      number: jobs.number,
      status: jobs.status,
      place: locations.name,
      address: locations.address,
      city: locations.city,
    })
    .from(bookings)
    .innerJoin(jobs, eq(jobs.id, bookings.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .where(
      and(
        eq(bookings.companyId, user.companyId),
        eq(bookings.jobId, jobId),
        eq(bookings.technicianId, user.id),
        eq(bookings.status, "done"),
      ),
    )
    .orderBy(desc(bookings.finishedAt))
    .limit(1);
  if (!row) throw notFound("This job is not on your list.");
  const finishedOn = row.booking.finishedAt
    ? localDate(row.booking.finishedAt, company.timeZone)
    : null;
  if (finishedOn !== todayOf(context, company)) {
    throw conflict(
      "Payments on site are taken on the day of the visit. The office records later payments.",
      undefined,
      "not_today",
    );
  }
  return row;
}

/** The invoice of a visit, and why the technician cannot take a payment, if so. */
async function billOf(
  context: AppContext,
  executor: Executor,
  company: Company,
  jobId: string,
) {
  const invoice = await liveInvoiceOfJob(executor, jobId);
  const summary = invoice
    ? summarize(
        invoice,
        (await paidOf(executor, [invoice.id])).get(invoice.id),
        todayOf(context, company),
      )
    : null;
  return { invoice, summary, blocked: blockOf(invoice, summary) };
}

function blockOf(invoice: Invoice | null, summary: InvoiceSummary | null) {
  if (!invoice || !summary) {
    return "This job has no invoice yet. Ask the office.";
  }
  if (invoice.status === "void") return "The invoice of this job is void.";
  if (invoice.locationId === null) {
    return "This visit is on a combined invoice. The office bills it.";
  }
  if (summary.onItsWay) {
    return "The payment is on its way. There is nothing more to take.";
  }
  if (invoice.status === "sent" && summary.balanceCents === 0) {
    return "The invoice is paid in full.";
  }
  if (invoice.totalCents <= 0) {
    return "The invoice has no price yet. Ask the office.";
  }
  return null;
}

export async function readTechPayment(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
) {
  const company = await loadCompany(context.db, user.companyId);
  const visit = await ownFinishedVisit(
    context,
    context.db,
    user,
    jobId,
    company,
  );
  const { invoice, summary, blocked } = await billOf(
    context,
    context.db,
    company,
    jobId,
  );
  const to = invoice ? await recipientsOf(context.db, invoice) : null;
  const chargesCards =
    company.chargeSavedCards && company.sendInvoiceOnCompletion;
  const card =
    invoice && context.stripe && chargesCards
      ? await savedCardForInvoice(context, context.db, {
          customerId: invoice.customerId,
          live: context.stripe.live,
          visits: await jobsOfInvoice(context.db, invoice),
        })
      : null;
  return {
    job: {
      id: jobId,
      number: visit.number,
      place: visit.place,
      address: `${visit.address}, ${visit.city}`,
    },
    invoice: summary && {
      label: summary.label,
      state: summary.state,
      stateText: summary.stateText,
      totalCents: summary.totalCents,
      paidCents: summary.paidCents,
      balanceCents: summary.balanceCents,
      onItsWay: summary.onItsWay,
      heldUntil: summary.heldUntil,
    },
    /** Where the receipt or the invoice goes. */
    sendsTo: to ? [...to.emails, ...(to.mobile ? [to.mobile] : [])] : [],
    blocked,
    methods: ON_SITE_METHODS,
    /** The customer can pay on their own phone. */
    payByPhone: !blocked && canPayOnline(context, summary?.balanceCents ?? 0),
    /** "Visa ending 4242": charged when nobody pays on site. */
    savedCard: card?.coversVisits ? card.label : null,
    holdMinutes: HOLD_MINUTES,
  };
}

export async function takeTechPayment(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
  input: {
    method: OnSiteMethod;
    amountCents: number;
    reference: string | null;
  },
): Promise<{
  balanceCents: number;
  receipt: Delivery[];
  invoiceSent: Delivery[];
}> {
  if (input.method === "check" && !input.reference) {
    throw badRequest("Check the marked fields.", {
      reference: "Type the check number.",
    });
  }
  return context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, user.companyId);
    await ownFinishedVisit(context, tx, user, jobId, company);
    const { invoice, blocked } = await billOf(context, tx, company, jobId);
    if (!invoice || blocked) {
      throw conflict(
        blocked ?? "This job has no invoice yet.",
        undefined,
        "cannot_take",
      );
    }
    const result = await takePayment(context, tx, {
      company,
      invoice,
      author: user,
      channel: "on_site",
      payment: {
        amountCents: input.amountCents,
        method: input.method,
        reference: input.reference,
        note: null,
      },
    });
    // Part paid: the invoice goes out for the rest.
    const invoiceSent =
      result.balanceCents > 0
        ? await sendAfterPartPayment(context, tx, {
            company,
            invoice: result.invoice,
            author: user,
          })
        : [];
    return {
      balanceCents: result.balanceCents,
      receipt: result.reports.sent,
      invoiceSent,
    };
  });
}

/**
 * The customer pays on their own phone: a link for the code on the
 * technician's screen. The invoice waits another 30 minutes for it.
 */
export async function makeTechPayLink(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
): Promise<{ url: string; heldUntil: Date | null }> {
  if (!context.stripe) throw notFound("Online payment is not available.");
  return context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, user.companyId);
    await ownFinishedVisit(context, tx, user, jobId, company);
    const { invoice, summary, blocked } = await billOf(
      context,
      tx,
      company,
      jobId,
    );
    if (!invoice || !summary || blocked) {
      throw conflict(
        blocked ?? "This job has no invoice yet.",
        undefined,
        "cannot_take",
      );
    }
    if (!canPayOnline(context, summary.balanceCents)) {
      throw conflict(
        "This amount is too small to pay online.",
        undefined,
        "too_small",
      );
    }
    const { status } = await lockInvoice(tx, company.id, invoice.id);
    const heldUntil =
      status === "draft"
        ? new Date(context.now().getTime() + HOLD_MINUTES * 60_000)
        : null;
    if (heldUntil) {
      await tx
        .update(invoices)
        .set({ heldUntil })
        .where(eq(invoices.id, invoice.id));
    }
    return {
      url: await createRecordLink(context, tx, {
        companyId: company.id,
        purpose: "invoice",
        recordId: invoice.id,
      }),
      heldUntil,
    };
  });
}

/**
 * No payment on site: the saved card is charged, or the invoice goes to the
 * customer now.
 */
export async function skipTechPayment(
  context: AppContext,
  user: CurrentUser,
  jobId: string,
): Promise<{ invoiceSent: Delivery[] }> {
  return context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, user.companyId);
    await ownFinishedVisit(context, tx, user, jobId, company);
    const invoice = await liveInvoiceOfJob(tx, jobId);
    if (!invoice || invoice.status !== "draft" || !invoice.heldUntil) {
      // Sent already, by the clock or by the office: nothing to do.
      return { invoiceSent: [] };
    }
    return {
      invoiceSent: await releaseHold(context, tx, {
        company,
        invoice,
        author: user,
      }),
    };
  });
}
