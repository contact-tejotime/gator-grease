import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { invoices, payments } from "../../db/schema/index.ts";
import { localDate } from "../../lib/dates.ts";
import { ApiError, notFound } from "../../lib/errors.ts";
import { invoicePdf } from "../../pdf/invoice.ts";
import { customerContact, loadCompany, todayOf } from "../company/company.ts";
import { requireCustomer } from "../customers/service.ts";
import { readStored } from "../files/stored.ts";
import { openRecordLink } from "../links/service.ts";
import { saveCardWords } from "../online/cards.ts";
import { checkInvoicePayments, startPayment } from "../online/service.ts";
import { savedCardOf } from "../online/summary.ts";
import { storeReportPdf } from "../reports/service.ts";
import { dueOnOf, reportOpen, termsWords } from "./rules.ts";
import {
  canPayOnline,
  documentOf,
  jobsOfInvoice,
  linesOfInvoice,
  payDemo,
  type Invoice,
} from "./service.ts";
import { paidOf, summarize } from "./summary.ts";

/*
 * The invoice link the customer gets: the invoice, how to pay, the PDF, and
 * once it is paid, the service report. No login: the token is the key.
 */

async function openInvoice(context: AppContext, token: string) {
  const { companyId, recordId } = await openRecordLink(
    context,
    "invoice",
    token,
  );
  const [invoice] = await context.db
    .select()
    .from(invoices)
    .where(and(eq(invoices.companyId, companyId), eq(invoices.id, recordId)));
  // A draft is not the customer's yet: it answers like a wrong link. Unless
  // the technician holds it on site and shows the customer this link.
  if (!invoice || (invoice.status === "draft" && !invoice.heldUntil)) {
    throw new ApiError(
      404,
      "link_expired",
      "This link does not work anymore. Ask us for a new one.",
    );
  }
  const company = await loadCompany(context.db, companyId);
  if (invoice.status !== "draft") return { company, invoice };
  const { termsDays } = await requireCustomer(
    context.db,
    companyId,
    invoice.customerId,
  );
  const issuedOn = todayOf(context, company);
  return {
    company,
    // As it will be once it is paid, or sent.
    invoice: {
      ...invoice,
      status: "sent" as const,
      issuedOn,
      termsDays,
      dueOn: dueOnOf(issuedOn, termsDays),
    },
  };
}

export async function readPublicInvoice(
  context: AppContext,
  token: string,
  /** The customer is back from Stripe's page: ask how it went first. */
  check = false,
) {
  const { db } = context;
  let unsure = false;
  if (check) {
    const { recordId } = await openRecordLink(context, "invoice", token);
    unsure = !(await checkInvoicePayments(context, recordId));
  }
  const { company, invoice } = await openInvoice(context, token);
  const today = todayOf(context, company);
  const paid = (await paidOf(db, [invoice.id])).get(invoice.id);
  const summary = summarize(invoice, paid, today);
  const customer = await requireCustomer(db, company.id, invoice.customerId);
  const list = await jobsOfInvoice(db, invoice);
  const lines = await linesOfInvoice(db, invoice.id);
  const received = await db
    .select({
      amountCents: payments.amountCents,
      method: payments.method,
      paidAt: payments.paidAt,
    })
    .from(payments)
    .where(eq(payments.invoiceId, invoice.id))
    .orderBy(asc(payments.paidAt), asc(payments.sequence));
  const open = summary.state !== "paid" && summary.state !== "void";
  const { stripe } = context;
  const payable =
    open && !summary.onItsWay && canPayOnline(context, summary.balanceCents);
  return {
    company: customerContact(company),
    label: summary.label,
    state: summary.state,
    stateText: summary.stateText,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    terms: termsWords(invoice.termsDays),
    billTo: customer.billingName ?? customer.name,
    jobs: list.map((job) => ({
      id: job.id,
      number: job.number,
      place: job.place,
      address: `${job.address}, ${job.city}`,
      description: job.description,
      servedOn: job.closedAt ? localDate(job.closedAt, company.timeZone) : null,
      gallons: job.reportGallons,
      report: reportOpen(
        summary.state,
        job.reportStatus,
        company.holdReportUntilPaid,
      )
        ? ("ready" as const)
        : job.reportStatus === "held" || job.reportStatus === "sent"
          ? ("held" as const)
          : ("none" as const),
    })),
    lines: lines.map(({ description, quantity, unitPriceCents }) => ({
      description,
      quantity,
      unitPriceCents,
    })),
    subtotalCents: invoice.subtotalCents,
    taxCents: invoice.taxCents,
    totalCents: invoice.totalCents,
    paidCents: summary.paidCents,
    refundedCents: summary.refundedCents,
    balanceCents: summary.balanceCents,
    payments: received.map((payment) => ({
      paidOn: localDate(payment.paidAt, company.timeZone),
      method: payment.method,
      amountCents: payment.amountCents,
    })),
    paymentInstructions: open ? company.paymentInstructions : null,
    reportHeld: company.holdReportUntilPaid,
    demoPayments: open && context.config.demoPayments,
    /** The customer can pay on Stripe's page. */
    online:
      payable && stripe
        ? {
            live: stripe.live,
            saveCardWords: saveCardWords(company),
            cardSaved:
              (await savedCardOf(db, invoice.customerId, stripe.live)) !== null,
          }
        : null,
    /** A payment for the whole balance is on its way: nothing to do. */
    onItsWay: summary.onItsWay,
    /** Stripe did not answer just now: a payment may be missing here. */
    unsure,
  };
}

/** "Pay now" on the link: the address of Stripe's page. */
export async function startPublicPayment(
  context: AppContext,
  token: string,
  input: { saveCard: boolean },
): Promise<{ url: string }> {
  const { company, invoice } = await openInvoice(context, token);
  // Paid a minute ago on a page that is still open here? Then not again.
  await checkInvoicePayments(context, invoice.id);
  return startPayment(context, {
    company,
    invoiceId: invoice.id,
    token,
    saveCard: input.saveCard,
  });
}

/** "Pay" on the link. Only while demo payments are switched on. */
export async function payPublicInvoice(
  context: AppContext,
  token: string,
): Promise<void> {
  if (!context.config.demoPayments) {
    throw notFound("Online payment is not available.");
  }
  const { company, invoice } = await openInvoice(context, token);
  await payDemo(context, company, invoice.id);
}

export async function readPublicInvoicePdf(
  context: AppContext,
  token: string,
): Promise<{ name: string; data: Buffer }> {
  const { company, invoice } = await openInvoice(context, token);
  const document = await documentOf(context, context.db, company, invoice);
  return {
    name: `Invoice ${document.label}.pdf`,
    data: await invoicePdf(context, company, document),
  };
}

/** The service report of one job on the invoice, once it is released. */
export async function readPublicReport(
  context: AppContext,
  token: string,
  jobId: string,
): Promise<{ name: string; data: Buffer }> {
  const { company, invoice } = await openInvoice(context, token);
  const job = await reportableJob(context, company, invoice, jobId);
  const fileId = await storeReportPdf(context, company.id, job.id);
  const stored = fileId ? await readStored(context, fileId) : null;
  if (!stored) throw notFound("This service report is not ready.");
  return {
    name: `Service report, job ${job.number}.pdf`,
    data: stored.data,
  };
}

async function reportableJob(
  context: AppContext,
  company: Awaited<ReturnType<typeof loadCompany>>,
  invoice: Invoice,
  jobId: string,
) {
  const today = todayOf(context, company);
  const paid = (await paidOf(context.db, [invoice.id])).get(invoice.id);
  const { state } = summarize(invoice, paid, today);
  const job = (await jobsOfInvoice(context.db, invoice)).find(
    (row) => row.id === jobId,
  );
  if (
    !job ||
    !reportOpen(state, job.reportStatus, company.holdReportUntilPaid)
  ) {
    throw notFound(
      "The service report is released when the invoice is paid in full.",
    );
  }
  return job;
}
