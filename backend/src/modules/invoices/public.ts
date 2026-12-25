import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { invoices, payments } from "../../db/schema/index.ts";
import { localDate } from "../../lib/dates.ts";
import { ApiError, notFound } from "../../lib/errors.ts";
import { invoicePdf } from "../../pdf/invoice.ts";
import { loadCompany, todayOf } from "../company/company.ts";
import { requireCustomer } from "../customers/service.ts";
import { readStored } from "../files/stored.ts";
import { openRecordLink } from "../links/service.ts";
import { isPlaceholder } from "../loads/manifests.ts";
import { storeReportPdf } from "../reports/service.ts";
import { termsWords } from "./rules.ts";
import {
  documentOf,
  jobsOfInvoice,
  linesOfInvoice,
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
  // A draft is not the customer's yet: it answers like a wrong link.
  if (!invoice || invoice.status === "draft") {
    throw new ApiError(
      404,
      "link_expired",
      "This link does not work anymore. Ask us for a new one.",
    );
  }
  const company = await loadCompany(context.db, companyId);
  return { company, invoice };
}

/** A report the customer may download: released, on a paid invoice. */
const reportOpen = (
  state: string,
  report: string | null,
  holdReportUntilPaid: boolean,
) => report === "sent" && (state === "paid" || !holdReportUntilPaid);

export async function readPublicInvoice(context: AppContext, token: string) {
  const { company, invoice } = await openInvoice(context, token);
  const { db } = context;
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
  return {
    company: {
      name: company.name,
      // A sample "[PHONE]" is not shown to a customer.
      phone: isPlaceholder(company.phone) ? null : company.phone,
      email: isPlaceholder(company.email) ? null : company.email,
      timeZone: company.timeZone,
    },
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
    balanceCents: summary.balanceCents,
    payments: received.map((payment) => ({
      paidOn: localDate(payment.paidAt, company.timeZone),
      method: payment.method,
      amountCents: payment.amountCents,
    })),
    paymentInstructions: open ? company.paymentInstructions : null,
    reportHeld: company.holdReportUntilPaid,
  };
}

export async function readPublicInvoicePdf(
  context: AppContext,
  token: string,
): Promise<{ name: string; data: Buffer }> {
  const { company, invoice } = await openInvoice(context, token);
  const document = await documentOf(context.db, company, invoice);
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
