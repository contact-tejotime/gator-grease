import { and, desc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { bookings, jobs, locations } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { localDate } from "../../lib/dates.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import type { Delivery } from "../jobs/notify.ts";
import { HOLD_MINUTES } from "./rules.ts";
import {
  recipientsOf,
  releaseHold,
  sendAfterPartPayment,
  takePayment,
  type Invoice,
} from "./service.ts";
import { liveInvoiceOfJob, paidOf, summarize } from "./summary.ts";

/*
 * "Take payment" on the technician's phone. The technician records money
 * they took on site: cash, a check, or a card on the company's own reader.
 * The amount is shown only here.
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

/** Why the technician cannot take a payment for this invoice, if so. */
function blockOf(invoice: Invoice | null, balanceCents: number) {
  if (!invoice) return "This job has no invoice yet. Ask the office.";
  if (invoice.status === "void") return "The invoice of this job is void.";
  if (invoice.locationId === null) {
    return "This visit is on a combined invoice. The office bills it.";
  }
  if (invoice.status === "sent" && balanceCents === 0) {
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
  const invoice = await liveInvoiceOfJob(context.db, jobId);
  const paid = invoice
    ? (await paidOf(context.db, [invoice.id])).get(invoice.id)
    : undefined;
  const summary = invoice
    ? summarize(invoice, paid, todayOf(context, company))
    : null;
  const to = invoice ? await recipientsOf(context.db, invoice) : null;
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
      heldUntil: summary.heldUntil,
    },
    /** Where the receipt or the invoice goes. */
    sendsTo: to ? [...to.emails, ...(to.mobile ? [to.mobile] : [])] : [],
    blocked: blockOf(invoice, summary?.balanceCents ?? 0),
    methods: ON_SITE_METHODS,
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
    const invoice = await liveInvoiceOfJob(tx, jobId);
    const paid = invoice
      ? ((await paidOf(tx, [invoice.id])).get(invoice.id)?.paidCents ?? 0)
      : 0;
    const blocked = blockOf(
      invoice,
      invoice ? Math.max(0, invoice.totalCents - paid) : 0,
    );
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

/** No payment on site: the invoice goes to the customer now. */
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
