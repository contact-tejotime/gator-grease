import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor, Transaction } from "../../db/client.ts";
import {
  customers,
  invoiceJobs,
  invoiceLines,
  invoices,
  jobLines,
  jobs,
  locations,
  onlinePayments,
  payments,
  serviceReports,
  users,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { takeNumber } from "../../lib/counters.ts";
import {
  dateLabel,
  localDate,
  zonedMoment,
  type DateString,
} from "../../lib/dates.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { moneyLabel } from "../../lib/money.ts";
import {
  invoiceReady,
  paymentReceived,
  reportReady,
  type MessageContent,
} from "../../messages/templates.ts";
import { invoicePdf, type InvoiceDocument } from "../../pdf/invoice.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import { requireCustomer } from "../customers/service.ts";
import { saveFile } from "../files/service.ts";
import { writeDiary, type Author } from "../jobs/diary.ts";
import type { Delivery } from "../jobs/notify.ts";
import { lineSteps, type Job } from "../jobs/service.ts";
import { createRecordLink } from "../links/service.ts";
import { onlineOfInvoice, savedCardForInvoice } from "../online/summary.ts";
import { totalsOf } from "../pricing/rules.ts";
import { completionSteps, reportPdfIn } from "../reports/service.ts";
import { startSteps } from "../scheduling/tech.ts";
import {
  dueOnOf,
  HOLD_MINUTES,
  invoiceLabel,
  LEAST_ONLINE_CENTS,
  METHOD_WORDS,
  termsWords,
  type PaymentMethod,
  type PaymentState,
} from "./rules.ts";
import {
  givenBackCents,
  liveInvoiceOfJob,
  paidOf,
  summarize,
  takenBackCents,
  type InvoiceSummary,
} from "./summary.ts";

export type Invoice = typeof invoices.$inferSelect;
export type Line = {
  jobId: string | null;
  description: string;
  quantity: number;
  unitPriceCents: number;
};

const authorId = (author: Author) => ("id" in author ? author.id : null);

/* ---------- Reading the parts ---------- */

export async function lockInvoice(
  tx: Transaction,
  companyId: string,
  id: string,
): Promise<Invoice> {
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.companyId, companyId), eq(invoices.id, id)))
    .for("update");
  if (!invoice) throw notFound("This invoice does not exist.");
  return invoice;
}

async function requireInvoice(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Invoice> {
  const [invoice] = await executor
    .select()
    .from(invoices)
    .where(and(eq(invoices.companyId, companyId), eq(invoices.id, id)));
  if (!invoice) throw notFound("This invoice does not exist.");
  return invoice;
}

export function linesOfInvoice(executor: Executor, invoiceId: string) {
  return executor
    .select({
      id: invoiceLines.id,
      jobId: invoiceLines.jobId,
      description: invoiceLines.description,
      quantity: invoiceLines.quantity,
      unitPriceCents: invoiceLines.unitPriceCents,
    })
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, invoiceId))
    .orderBy(asc(invoiceLines.position));
}

/** The jobs an invoice covers, oldest visit first. */
export async function jobsOfInvoice(executor: Executor, invoice: Invoice) {
  return executor
    .select({
      id: jobs.id,
      number: jobs.number,
      status: jobs.status,
      description: jobs.description,
      poNumber: jobs.poNumber,
      closedAt: jobs.closedAt,
      locationId: jobs.locationId,
      place: locations.name,
      address: locations.address,
      city: locations.city,
      copyEmail: locations.documentsCopyEmail,
      contactPhone: locations.contactPhone,
      reportStatus: serviceReports.status,
      reportSentAt: serviceReports.sentAt,
      reportGallons: serviceReports.totalGallons,
    })
    .from(invoiceJobs)
    .innerJoin(jobs, eq(jobs.id, invoiceJobs.jobId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(serviceReports, eq(serviceReports.jobId, jobs.id))
    .where(
      and(
        eq(invoiceJobs.invoiceId, invoice.id),
        // A void invoice still shows the jobs it covered.
        invoice.status === "void" ? undefined : eq(invoiceJobs.live, true),
      ),
    )
    .orderBy(asc(jobs.closedAt), asc(jobs.number));
}
type InvoiceJob = Awaited<ReturnType<typeof jobsOfInvoice>>[number];

function jobLinesOf(executor: Executor, jobId: string) {
  return executor
    .select({
      description: jobLines.description,
      quantity: jobLines.quantity,
      unitPriceCents: jobLines.unitPriceCents,
    })
    .from(jobLines)
    .where(eq(jobLines.jobId, jobId))
    .orderBy(asc(jobLines.position));
}

/** Puts the lines in order and stores the totals they add up to. */
async function storeLines(
  tx: Transaction,
  invoice: Invoice,
  lines: readonly Line[],
): Promise<Invoice> {
  await tx.delete(invoiceLines).where(eq(invoiceLines.invoiceId, invoice.id));
  if (lines.length > 0) {
    await tx.insert(invoiceLines).values(
      lines.map((line, position) => ({
        companyId: invoice.companyId,
        invoiceId: invoice.id,
        jobId: line.jobId,
        description: line.description,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        position,
      })),
    );
  }
  const totals = totalsOf(lines, invoice.taxRateBasisPoints);
  if (totals.totalCents < 0) {
    throw badRequest("Check the marked fields.", {
      lines: "The total cannot be below zero.",
    });
  }
  const [stored] = await tx
    .update(invoices)
    .set(totals)
    .where(eq(invoices.id, invoice.id))
    .returning();
  return stored ?? invoice;
}

/**
 * The lines of each job in visit order, with one job's lines replaced, then
 * the lines the office typed.
 */
async function rebuildFromJobs(
  tx: Transaction,
  invoice: Invoice,
  replace: { jobId: string; lines: Omit<Line, "jobId">[] },
): Promise<Invoice> {
  const current = await linesOfInvoice(tx, invoice.id);
  const lines: Line[] = [];
  for (const job of await jobsOfInvoice(tx, invoice)) {
    if (job.id === replace.jobId) {
      lines.push(...replace.lines.map((line) => ({ ...line, jobId: job.id })));
    } else {
      lines.push(...current.filter((line) => line.jobId === job.id));
    }
  }
  lines.push(...current.filter((line) => line.jobId === null));
  return storeLines(tx, invoice, lines);
}

/** Writes the same diary line on every job of the invoice. */
export async function noteOnJobs(
  context: AppContext,
  executor: Executor,
  invoice: Invoice,
  entry: {
    kind: "status" | "message" | "note";
    author: Author;
    text: string;
    messageId?: string;
  },
  jobIds?: readonly string[],
) {
  const ids =
    jobIds ?? (await jobsOfInvoice(executor, invoice)).map((job) => job.id);
  for (const jobId of ids) {
    await writeDiary(context, executor, {
      companyId: invoice.companyId,
      jobId,
      ...entry,
    });
  }
}

/* ---------- The draft that follows the job ---------- */

/**
 * The invoice of a job, made as a draft when the job starts. A customer who
 * wants one combined invoice gets the job added to their open draft.
 */
export async function ensureJobInvoice(
  context: AppContext,
  tx: Transaction,
  input: { job: Job; author: Author },
): Promise<Invoice> {
  const { job, author } = input;
  const existing = await liveInvoiceOfJob(tx, job.id);
  if (existing) return existing;
  const customer = await requireCustomer(tx, job.companyId, job.customerId);
  const combined = customer.invoiceMode === "combined";
  let invoice: Invoice | undefined;
  if (combined) {
    [invoice] = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.companyId, job.companyId),
          eq(invoices.customerId, customer.id),
          eq(invoices.status, "draft"),
          isNull(invoices.locationId),
        ),
      )
      .orderBy(desc(invoices.createdAt))
      .limit(1)
      .for("update");
  }
  const made = !invoice;
  if (!invoice) {
    [invoice] = await tx
      .insert(invoices)
      .values({
        companyId: job.companyId,
        number: await takeNumber(tx, job.companyId, "invoice"),
        customerId: customer.id,
        locationId: combined ? null : job.locationId,
        taxRateBasisPoints: job.taxRateBasisPoints,
        createdBy: authorId(author),
        createdAt: context.now(),
      })
      .returning();
    if (!invoice) throw new Error("The invoice was not made.");
  }
  await tx.insert(invoiceJobs).values({
    companyId: job.companyId,
    invoiceId: invoice.id,
    jobId: job.id,
    createdAt: context.now(),
  });
  const stored = await rebuildFromJobs(tx, invoice, {
    jobId: job.id,
    lines: await jobLinesOf(tx, job.id),
  });
  await writeDiary(context, tx, {
    companyId: job.companyId,
    jobId: job.id,
    kind: "status",
    author,
    text: made
      ? `Draft invoice ${invoiceLabel(stored.number)} made: ${moneyLabel(stored.totalCents)}.`
      : `Added to the combined draft invoice ${invoiceLabel(stored.number)}, now ${moneyLabel(stored.totalCents)}.`,
  });
  return stored;
}

/**
 * What the customer owes has changed: a pay page that is still open asks for
 * the old amount, so it is closed.
 */
async function closePayPages(
  context: AppContext,
  tx: Transaction,
  invoiceId: string,
): Promise<void> {
  if (!context.stripe) return;
  const [open] = await tx
    .select({ id: onlinePayments.id })
    .from(onlinePayments)
    .where(
      and(
        eq(onlinePayments.invoiceId, invoiceId),
        eq(onlinePayments.status, "open"),
      ),
    )
    .limit(1);
  if (open) await context.queue.send(tx, "close-pay-pages", { invoiceId });
}

/** While the invoice is a draft, it follows the prices of the job. */
export async function followJobLines(
  context: AppContext,
  tx: Transaction,
  input: { job: Job },
): Promise<void> {
  const current = await liveInvoiceOfJob(tx, input.job.id);
  if (current?.status !== "draft") return;
  const invoice = await lockInvoice(tx, current.companyId, current.id);
  await rebuildFromJobs(tx, invoice, {
    jobId: input.job.id,
    lines: await jobLinesOf(tx, input.job.id),
  });
  await closePayPages(context, tx, invoice.id);
}

/* ---------- Issuing and sending ---------- */

/**
 * A draft becomes an invoice the customer may see and pay: it gets its date
 * and due date. Sending, a payment on site and the office all issue it.
 */
export async function issue(
  context: AppContext,
  tx: Transaction,
  invoice: Invoice,
  company: Company,
): Promise<Invoice> {
  if (invoice.status !== "draft") return invoice;
  const lines = await linesOfInvoice(tx, invoice.id);
  if (lines.length === 0 || invoice.totalCents <= 0) {
    throw conflict(
      "Add a price before the invoice goes to the customer.",
      undefined,
      "invoice_empty",
    );
  }
  const customer = await requireCustomer(
    tx,
    invoice.companyId,
    invoice.customerId,
  );
  const issuedOn = todayOf(context, company);
  const [issued] = await tx
    .update(invoices)
    .set({
      status: "sent",
      issuedOn,
      termsDays: customer.termsDays,
      dueOn: dueOnOf(issuedOn, customer.termsDays),
      heldUntil: null,
    })
    .where(eq(invoices.id, invoice.id))
    .returning();
  return issued ?? invoice;
}

/** Who gets the invoice when nobody says otherwise. */
export async function recipientsOf(executor: Executor, invoice: Invoice) {
  const customer = await requireCustomer(
    executor,
    invoice.companyId,
    invoice.customerId,
  );
  const list = await jobsOfInvoice(executor, invoice);
  const copies = list.map((job) => job.copyEmail);
  const phones = [...new Set(list.map((job) => job.contactPhone))];
  return {
    name: customer.billingName ?? customer.name,
    emails: [
      ...new Set(
        [customer.documentsEmail, ...copies].filter((email): email is string =>
          Boolean(email),
        ),
      ),
    ],
    mobile:
      customer.billingPhone ??
      (phones.length === 1 ? (phones[0] ?? null) : null),
  };
}

/** "Bayside Grill, service on 23 Dec 2026". */
export function whatOf(list: InvoiceJob[], timeZone: string): string {
  if (list.length === 1 && list[0]) {
    const job = list[0];
    return job.closedAt
      ? `${job.place}, service on ${dateLabel(localDate(job.closedAt, timeZone))}`
      : job.place;
  }
  const places = [...new Set(list.map((job) => job.place))];
  return `${list.length} visits at ${places.join(", ")}`;
}

/** Sends messages once and notes them on every job of the invoice. */
export async function tellAboutInvoice(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    author: Author;
    what: string;
    content: MessageContent;
    emails: string[];
    mobile: string | null;
    attachments?: string[];
  },
): Promise<Delivery[]> {
  const targets = [
    ...input.emails.map((to) => ({ channel: "email" as const, to })),
    ...(input.mobile ? [{ channel: "text" as const, to: input.mobile }] : []),
  ];
  const jobIds = (await jobsOfInvoice(tx, input.invoice)).map((job) => job.id);
  const deliveries: Delivery[] = [];
  for (const { channel, to } of targets) {
    const message = await context.messenger.send(tx, {
      companyId: input.company.id,
      company: input.company.name,
      channel,
      to,
      content: input.content,
      attachments: channel === "email" ? input.attachments : undefined,
    });
    deliveries.push({ channel, to, status: message.status });
    await noteOnJobs(
      context,
      tx,
      input.invoice,
      {
        kind: "message",
        author: input.author,
        text: `${input.what} by ${channel} to ${to}.`,
        messageId: message.id,
      },
      jobIds,
    );
  }
  return deliveries;
}

/** Makes the PDF of the invoice as it is now and keeps it. */
async function storeInvoicePdf(
  context: AppContext,
  tx: Transaction,
  company: Company,
  invoice: Invoice,
): Promise<string> {
  const document = await documentOf(context, tx, company, invoice);
  const saved = await saveFile(context, tx, {
    companyId: invoice.companyId,
    uploadedBy: null,
    data: await invoicePdf(context, company, document),
    type: "application/pdf",
    originalName: `Invoice ${document.label}.pdf`,
  });
  await tx
    .update(invoices)
    .set({ pdfFileId: saved.id })
    .where(eq(invoices.id, invoice.id));
  return saved.id;
}

/** Whether the customer can pay this balance on the link. */
export const canPayOnline = (
  context: Pick<AppContext, "stripe">,
  balanceCents: number,
) => context.stripe !== null && balanceCents >= LEAST_ONLINE_CENTS;

/** Asking for money that is already on its way would only confuse. */
function refuseOnItsWay(summary: InvoiceSummary): void {
  if (!summary.onItsWay) return;
  throw conflict(
    "A payment for this invoice is on its way. Wait until it has arrived.",
    undefined,
    "on_its_way",
  );
}

/**
 * Issues the invoice when it is a draft, and sends it, or a reminder, by
 * email and text with the link to see and pay it.
 */
async function deliver(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    author: Author;
    to: { emails: string[]; mobile: string | null };
    reminder: boolean;
    /** An online payment that did not go through, as a sentence. */
    failed?: string;
  },
): Promise<{ url: string; sent: Delivery[]; invoice: Invoice }> {
  const { company, author } = input;
  const invoice = await issue(context, tx, input.invoice, company);
  const list = await jobsOfInvoice(tx, invoice);
  const paid = (await paidOf(tx, [invoice.id])).get(invoice.id);
  const balance = invoice.totalCents - (paid?.paidCents ?? 0);
  const url = await createRecordLink(context, tx, {
    companyId: invoice.companyId,
    purpose: "invoice",
    recordId: invoice.id,
  });
  const label = invoiceLabel(invoice.number);
  const pdf = await storeInvoicePdf(context, tx, company, invoice);
  const recipients = await recipientsOf(tx, invoice);
  const sent = await tellAboutInvoice(context, tx, {
    company,
    invoice,
    author,
    what: input.reminder
      ? `Reminder for invoice ${label} sent`
      : `Invoice ${label} sent`,
    content: invoiceReady({
      company: company.name,
      name: recipients.name,
      label,
      what: whatOf(list, company.timeZone),
      balance: moneyLabel(balance),
      due:
        invoice.dueOn && invoice.dueOn > (invoice.issuedOn ?? "")
          ? `Due on ${dateLabel(invoice.dueOn)}`
          : "Due on receipt",
      url,
      reminder: input.reminder,
      reportHeld: company.holdReportUntilPaid,
      payOnline: canPayOnline(context, balance),
      failed: input.failed ?? null,
    }),
    emails: input.to.emails,
    mobile: input.to.mobile,
    attachments: [pdf],
  });
  const [stored] = await tx
    .update(invoices)
    .set({ sentAt: context.now(), sentBy: authorId(author) })
    .where(eq(invoices.id, invoice.id))
    .returning();
  return { url, sent, invoice: stored ?? invoice };
}

type SendInput = { email: string | null; mobile: string | null };

export async function sendInvoice(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: SendInput,
): Promise<{ url: string; sent: Delivery[] }> {
  if (!input.email && !input.mobile) {
    throw badRequest("Check the marked fields.", {
      email: "Add an email or a mobile number.",
    });
  }
  return context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, user.companyId, id);
    if (invoice.status === "void") {
      throw conflict("This invoice is void.", undefined, "invoice_void");
    }
    const company = await loadCompany(tx, user.companyId);
    const summary = summarize(
      invoice,
      (await paidOf(tx, [invoice.id])).get(invoice.id),
      todayOf(context, company),
    );
    refuseOnItsWay(summary);
    if (summary.state === "paid") {
      throw conflict(
        "This invoice is paid. Send the service report again instead.",
        undefined,
        "already_paid",
      );
    }
    const { url, sent } = await deliver(context, tx, {
      company,
      invoice,
      author: user,
      to: {
        emails: input.email ? [input.email] : [],
        mobile: input.mobile,
      },
      reminder: false,
    });
    return { url, sent };
  });
}

export async function remindInvoice(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: SendInput,
): Promise<{ url: string; sent: Delivery[] }> {
  if (!input.email && !input.mobile) {
    throw badRequest("Check the marked fields.", {
      email: "Add an email or a mobile number.",
    });
  }
  return context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, user.companyId, id);
    const company = await loadCompany(tx, user.companyId);
    const summary = summarize(
      invoice,
      (await paidOf(tx, [invoice.id])).get(invoice.id),
      todayOf(context, company),
    );
    const { state } = summary;
    refuseOnItsWay(summary);
    if (state === "draft") {
      throw conflict("Send the invoice first.", undefined, "not_sent");
    }
    if (state === "void" || state === "paid") {
      throw conflict(
        state === "paid"
          ? "This invoice is paid: there is nothing to remind."
          : "This invoice is void.",
        undefined,
        state === "paid" ? "already_paid" : "invoice_void",
      );
    }
    const { url, sent } = await deliver(context, tx, {
      company,
      invoice,
      author: user,
      to: {
        emails: input.email ? [input.email] : [],
        mobile: input.mobile,
      },
      reminder: true,
    });
    return { url, sent };
  });
}

/** The automatic send: to the usual addresses. */
export async function sendNow(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    author: Author;
    /** An online payment that did not go through, as a sentence. */
    failed?: string;
  },
): Promise<Delivery[]> {
  const { company, invoice, author } = input;
  const label = invoiceLabel(invoice.number);
  if (invoice.totalCents <= 0) {
    await noteOnJobs(context, tx, invoice, {
      kind: "status",
      author,
      text: `Invoice ${label} was not sent: it has no price yet. Check it on the Invoices page.`,
    });
    return [];
  }
  const to = await recipientsOf(tx, invoice);
  if (to.emails.length === 0 && !to.mobile) {
    await noteOnJobs(context, tx, invoice, {
      kind: "status",
      author,
      text: `Invoice ${label} was not sent: the customer has no email or mobile number.`,
    });
    return [];
  }
  const { sent } = await deliver(context, tx, {
    company,
    invoice,
    author,
    to,
    reminder: false,
    failed: input.failed,
  });
  return sent;
}

/**
 * Charges the card the customer saved, in place of sending the invoice.
 * Answers false when there is no card to charge.
 */
type ChargeStep = (
  context: AppContext,
  tx: Transaction,
  input: { company: Company; invoice: Invoice; author: Author },
) => Promise<boolean>;
export const chargeSteps: ChargeStep[] = [];

/** The visit is done and nobody paid on site: the card, or else the invoice. */
async function chargeOrSend(
  context: AppContext,
  tx: Transaction,
  input: { company: Company; invoice: Invoice; author: Author },
): Promise<Delivery[]> {
  for (const step of chargeSteps) {
    if (await step(context, tx, input)) return [];
  }
  return sendNow(context, tx, input);
}

/* ---------- Completing a job ---------- */

/**
 * Completing a visit sends its invoice by itself. "Take payment" holds it
 * while the technician takes the payment on site. A combined invoice waits
 * for the office.
 */
export async function invoiceOnCompletion(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    job: Job;
    author: Author;
    takePayment: boolean;
  },
): Promise<void> {
  await invoiceTheVisit(context, tx, input);
  if (!input.company.holdReportUntilPaid) {
    await reportWithoutWaiting(context, tx, input);
  }
}

async function invoiceTheVisit(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    job: Job;
    author: Author;
    takePayment: boolean;
  },
): Promise<void> {
  const { company, job, author } = input;
  const draft = await ensureJobInvoice(context, tx, { job, author });
  const invoice = await lockInvoice(tx, company.id, draft.id);
  if (invoice.status !== "draft") return;
  const label = invoiceLabel(invoice.number);
  if (invoice.locationId === null) {
    await writeDiary(context, tx, {
      companyId: company.id,
      jobId: job.id,
      kind: "status",
      author,
      text: `On the combined invoice ${label}: the office sends it when it is complete.`,
    });
    return;
  }
  if (input.takePayment) {
    const heldUntil = new Date(context.now().getTime() + HOLD_MINUTES * 60_000);
    await tx
      .update(invoices)
      .set({ heldUntil })
      .where(eq(invoices.id, invoice.id));
    await writeDiary(context, tx, {
      companyId: company.id,
      jobId: job.id,
      kind: "status",
      author,
      text: `Invoice ${label} waits while ${author.name} takes the payment on site.`,
    });
    return;
  }
  if (!company.sendInvoiceOnCompletion) {
    await writeDiary(context, tx, {
      companyId: company.id,
      jobId: job.id,
      kind: "status",
      author,
      text: `Invoice ${label} is ready for the office to check and send.`,
    });
    return;
  }
  await chargeOrSend(context, tx, { company, invoice, author });
}

/**
 * The company sends service reports without waiting for the payment: the
 * report goes out as soon as the visit is complete.
 */
async function reportWithoutWaiting(
  context: AppContext,
  tx: Transaction,
  input: { company: Company; job: Job; author: Author },
): Promise<void> {
  const { company, job, author } = input;
  const fileId = await reportPdfIn(context, tx, company.id, job.id);
  const [released] = await tx
    .update(serviceReports)
    .set({ status: "sent", sentAt: context.now() })
    .where(
      and(eq(serviceReports.jobId, job.id), eq(serviceReports.status, "held")),
    )
    .returning({ id: serviceReports.id });
  if (!released) return;
  await writeDiary(context, tx, {
    companyId: company.id,
    jobId: job.id,
    kind: "status",
    author,
    text: "Service report released to the customer: reports do not wait for the payment.",
  });
  const [place] = await tx
    .select({
      name: locations.name,
      copyEmail: locations.documentsCopyEmail,
      customerName: customers.name,
      billingName: customers.billingName,
      documentsEmail: customers.documentsEmail,
    })
    .from(locations)
    .innerJoin(customers, eq(customers.id, locations.customerId))
    .where(eq(locations.id, job.locationId));
  if (!place) return;
  const emails = [
    ...new Set(
      [place.documentsEmail, place.copyEmail].filter((email): email is string =>
        Boolean(email),
      ),
    ),
  ];
  const invoice = await liveInvoiceOfJob(tx, job.id);
  const url =
    invoice && invoice.status === "sent"
      ? await createRecordLink(context, tx, {
          companyId: company.id,
          purpose: "invoice",
          recordId: invoice.id,
        })
      : null;
  const content = reportReady({
    company: company.name,
    name: place.billingName ?? place.customerName,
    place: place.name,
    servedOn: dateLabel(todayOf(context, company)),
    url,
  });
  for (const to of emails) {
    const message = await context.messenger.send(tx, {
      companyId: company.id,
      company: company.name,
      channel: "email",
      to,
      content,
      attachments: fileId ? [fileId] : [],
    });
    await writeDiary(context, tx, {
      companyId: company.id,
      jobId: job.id,
      kind: "message",
      author,
      text: `Service report sent by email to ${to}.`,
      messageId: message.id,
    });
  }
}

/**
 * "Take payment" waited too long: the invoice goes out as if the payment
 * had been skipped. Runs every minute.
 */
export async function sendHeldInvoices(context: AppContext): Promise<number> {
  const due = await context.db
    .select({ id: invoices.id, companyId: invoices.companyId })
    .from(invoices)
    .where(
      and(
        eq(invoices.status, "draft"),
        sql`${invoices.heldUntil} <= ${context.now()}`,
      ),
    );
  let sent = 0;
  for (const { id, companyId } of due) {
    await context.db.transaction(async (tx) => {
      const invoice = await lockInvoice(tx, companyId, id);
      if (
        invoice.status !== "draft" ||
        !invoice.heldUntil ||
        invoice.heldUntil > context.now()
      ) {
        return;
      }
      await tx
        .update(invoices)
        .set({ heldUntil: null })
        .where(eq(invoices.id, id));
      const company = await loadCompany(tx, companyId);
      if (!company.sendInvoiceOnCompletion) return;
      await chargeOrSend(context, tx, {
        company,
        invoice: { ...invoice, heldUntil: null },
        author: { name: "System" },
      });
      sent += 1;
    });
  }
  return sent;
}

/** "Skip": the payment is left to the invoice, which goes out now. */
export async function releaseHold(
  context: AppContext,
  tx: Transaction,
  input: { company: Company; invoice: Invoice; author: Author },
): Promise<Delivery[]> {
  const { company, author } = input;
  const invoice = await lockInvoice(tx, company.id, input.invoice.id);
  if (invoice.status !== "draft") return [];
  await tx
    .update(invoices)
    .set({ heldUntil: null })
    .where(eq(invoices.id, invoice.id));
  if (!company.sendInvoiceOnCompletion) {
    await noteOnJobs(context, tx, invoice, {
      kind: "status",
      author,
      text: `No payment on site. Invoice ${invoiceLabel(invoice.number)} is ready for the office to send.`,
    });
    return [];
  }
  return chargeOrSend(context, tx, {
    company,
    invoice: { ...invoice, heldUntil: null },
    author,
  });
}

/** A payment on site left a balance: the invoice goes out for the rest. */
export async function sendAfterPartPayment(
  context: AppContext,
  tx: Transaction,
  input: { company: Company; invoice: Invoice; author: Author },
): Promise<Delivery[]> {
  const { company, author } = input;
  const invoice = await lockInvoice(tx, company.id, input.invoice.id);
  if (!company.sendInvoiceOnCompletion) {
    await noteOnJobs(context, tx, invoice, {
      kind: "status",
      author,
      text: `Invoice ${invoiceLabel(invoice.number)} is part paid. It is ready for the office to send for the rest.`,
    });
    return [];
  }
  return sendNow(context, tx, { company, invoice, author });
}

/* ---------- Payments ---------- */

export type PaymentInput = {
  amountCents: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  /** The day the money came in. Empty means now. */
  paidOn?: DateString | null;
  /** Who handled an online payment, and its number there. */
  provider?: string;
  providerReference?: string;
};

const CHANNEL_WORDS = {
  office: "Payment recorded",
  on_site: "Paid on site",
  online: "Paid online",
};

/**
 * Records money received. A draft is issued first. A payment that brings
 * the balance to zero releases the service reports, once.
 */
export async function takePayment(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    author: Author;
    channel: keyof typeof CHANNEL_WORDS;
    payment: PaymentInput;
  },
): Promise<{
  invoice: Invoice;
  paymentId: string;
  balanceCents: number;
  reports: Released;
}> {
  const { company, author, payment } = input;
  let invoice = await lockInvoice(tx, company.id, input.invoice.id);
  if (invoice.status === "void") {
    throw conflict("This invoice is void.", undefined, "invoice_void");
  }
  invoice = await issue(context, tx, invoice, company);
  const paidBefore =
    (await paidOf(tx, [invoice.id])).get(invoice.id)?.paidCents ?? 0;
  const balance = invoice.totalCents - paidBefore;
  if (balance <= 0) {
    throw conflict("This invoice is paid already.", undefined, "already_paid");
  }
  if (payment.amountCents > balance) {
    throw badRequest("Check the marked fields.", {
      amountCents: `The balance is ${moneyLabel(balance)}. Record no more than that.`,
    });
  }
  const today = todayOf(context, company);
  if (payment.paidOn && payment.paidOn > today) {
    throw badRequest("Check the marked fields.", {
      paidOn: "The payment cannot be in the future.",
    });
  }
  const paidAt =
    payment.paidOn && payment.paidOn !== today
      ? zonedMoment(payment.paidOn, "12:00", company.timeZone)
      : context.now();
  const [stored] = await tx
    .insert(payments)
    .values({
      companyId: company.id,
      invoiceId: invoice.id,
      amountCents: payment.amountCents,
      method: payment.method,
      channel: input.channel,
      reference: payment.reference,
      note: payment.note,
      provider: payment.provider,
      providerReference: payment.providerReference,
      takenBy: authorId(author),
      paidAt,
      createdAt: context.now(),
    })
    .returning({ id: payments.id });
  if (!stored) throw new Error("The payment was not saved.");
  const left = balance - payment.amountCents;
  const label = invoiceLabel(invoice.number);
  await noteOnJobs(context, tx, invoice, {
    kind: "status",
    author,
    text: `${CHANNEL_WORDS[input.channel]}: ${moneyLabel(payment.amountCents)} by ${METHOD_WORDS[payment.method]}${payment.reference ? `, ${payment.reference}` : ""}, invoice ${label}. ${left === 0 ? "Paid in full." : `${moneyLabel(left)} still due.`}`,
  });
  await closePayPages(context, tx, invoice.id);
  const reports =
    left === 0
      ? await settle(context, tx, {
          company,
          invoice,
          author,
          amountCents: payment.amountCents,
          method: payment.method,
          with: input.channel === "online" ? payment.reference : null,
        })
      : { released: 0, sent: [] };
  return { invoice, paymentId: stored.id, balanceCents: left, reports };
}

export async function recordPayment(
  context: AppContext,
  user: CurrentUser,
  id: string,
  payment: PaymentInput,
) {
  await context.db.transaction(async (tx) => {
    const invoice = await requireInvoice(tx, user.companyId, id);
    const company = await loadCompany(tx, user.companyId);
    await takePayment(context, tx, {
      company,
      invoice,
      author: user,
      channel: "office",
      payment,
    });
  });
  return readInvoice(context, user.companyId, id);
}

/**
 * The demo "Pay" on the customer's link: records the whole balance as paid by
 * card. Nothing is charged. A second tap on Pay is not an error.
 */
export async function payDemo(
  context: AppContext,
  company: Company,
  invoiceId: string,
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, company.id, invoiceId);
    const paid =
      (await paidOf(tx, [invoice.id])).get(invoice.id)?.paidCents ?? 0;
    const balance = invoice.totalCents - paid;
    if (invoice.status === "sent" && balance <= 0) return;
    await takePayment(context, tx, {
      company,
      invoice,
      author: { name: "Customer, online" },
      channel: "office",
      payment: {
        amountCents: balance,
        method: "card",
        reference: "Demo payment",
        note: null,
        provider: "demo",
      },
    });
  });
}

type Released = { released: number; sent: Delivery[] };

/**
 * Paid in full: the held service reports are released, and the customer
 * gets the receipt with the reports attached. A report goes out once; the
 * office can send it again.
 */
async function settle(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    author: Author;
    amountCents: number;
    method: PaymentMethod;
    /** "Visa ending 4242", when it was paid online. */
    with?: string | null;
    again?: boolean;
  },
): Promise<Released> {
  const { company, invoice, author } = input;
  const list = await jobsOfInvoice(tx, invoice);
  const files: string[] = [];
  let released = 0;
  for (const job of list) {
    if (!job.reportStatus || job.reportStatus === "in_progress") continue;
    const fileId = await reportPdfIn(context, tx, company.id, job.id);
    if (fileId) files.push(fileId);
    if (job.reportStatus === "held") {
      await tx
        .update(serviceReports)
        .set({ status: "sent", sentAt: context.now() })
        .where(
          and(
            eq(serviceReports.jobId, job.id),
            eq(serviceReports.status, "held"),
          ),
        );
      released += 1;
      await writeDiary(context, tx, {
        companyId: company.id,
        jobId: job.id,
        kind: "status",
        author,
        text: "Invoice paid in full: service report released to the customer.",
      });
    }
  }
  const to = await recipientsOf(tx, invoice);
  const label = invoiceLabel(invoice.number);
  const url = await createRecordLink(context, tx, {
    companyId: invoice.companyId,
    purpose: "invoice",
    recordId: invoice.id,
  });
  const sent = await tellAboutInvoice(context, tx, {
    company,
    invoice,
    author,
    what: input.again
      ? `Service report for invoice ${label} sent again`
      : `Receipt for invoice ${label}${files.length > 0 ? " and the service report" : ""} sent`,
    content: paymentReceived({
      company: company.name,
      name: to.name,
      label,
      amount: moneyLabel(input.amountCents),
      how:
        input.method === "cash"
          ? "in cash"
          : `by ${METHOD_WORDS[input.method]}${input.with ? ` (${input.with})` : ""}`,
      reports: files.length,
      url,
      again: input.again ?? false,
    }),
    emails: to.emails,
    mobile: null,
    attachments: files,
  });
  return { released, sent };
}

/** The office sends the reports of a paid invoice again, or for the first time. */
export async function releaseReports(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<{ released: number; sent: Delivery[] }> {
  return context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, user.companyId, id);
    const company = await loadCompany(tx, user.companyId);
    const paid = (await paidOf(tx, [invoice.id])).get(invoice.id);
    const state = summarize(invoice, paid, todayOf(context, company)).state;
    if (state !== "paid") {
      throw conflict(
        "The service report is released only when the invoice is paid in full.",
        undefined,
        "not_paid",
      );
    }
    const list = await jobsOfInvoice(tx, invoice);
    if (
      !list.some(
        (job) => job.reportStatus && job.reportStatus !== "in_progress",
      )
    ) {
      throw conflict(
        "No service report is signed yet.",
        undefined,
        "no_report",
      );
    }
    return settle(context, tx, {
      company,
      invoice,
      author: user,
      amountCents: paid?.paidCents ?? 0,
      method: paid?.lastMethod ?? "cash",
      again: true,
    });
  });
}

/* ---------- Void ---------- */

export async function voidInvoice(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { reason: string },
) {
  await context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, user.companyId, id);
    if (invoice.status === "void") {
      throw conflict(
        "This invoice is void already.",
        undefined,
        "invoice_void",
      );
    }
    const paid = (await paidOf(tx, [invoice.id])).get(invoice.id);
    if (paid && paid.pendingCents > 0) {
      throw conflict(
        "A payment for this invoice is on its way, so it cannot be voided now.",
        undefined,
        "on_its_way",
      );
    }
    // Money that was given back does not hold the invoice.
    if (paid && paid.paidCents > paid.refundedCents) {
      throw conflict(
        "Payments are recorded on this invoice, so it cannot be voided.",
        undefined,
        "has_payments",
      );
    }
    const list = await jobsOfInvoice(tx, invoice);
    await tx
      .update(invoices)
      .set({
        status: "void",
        voidedAt: context.now(),
        voidedBy: user.id,
        voidReason: input.reason,
        heldUntil: null,
      })
      .where(eq(invoices.id, invoice.id));
    await tx
      .update(invoiceJobs)
      .set({ live: false })
      .where(eq(invoiceJobs.invoiceId, invoice.id));
    await closePayPages(context, tx, invoice.id);
    await noteOnJobs(
      context,
      tx,
      invoice,
      {
        kind: "status",
        author: user,
        text: `Invoice ${invoiceLabel(invoice.number)} voided: ${input.reason}`,
      },
      list.map((job) => job.id),
    );
  });
  return readInvoice(context, user.companyId, id);
}

/* ---------- The office makes and changes invoices ---------- */

/** Completed jobs that are on no invoice, by customer. */
export async function readyToInvoice(context: AppContext, companyId: string) {
  const rows = await context.db
    .select({
      id: jobs.id,
      number: jobs.number,
      customerId: jobs.customerId,
      customer: customers.name,
      invoiceMode: customers.invoiceMode,
      place: locations.name,
      description: jobs.description,
      closedAt: jobs.closedAt,
      totalCents: sql<number>`coalesce((select sum(l.quantity * l.unit_price_cents) from job_lines l where l.job_id = ${jobs.id}), 0)::int`,
    })
    .from(jobs)
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .innerJoin(locations, eq(locations.id, jobs.locationId))
    .where(
      and(
        eq(jobs.companyId, companyId),
        eq(jobs.status, "completed"),
        sql`not exists (select 1 from invoice_jobs ij where ij.job_id = ${jobs.id} and ij.live)`,
      ),
    )
    .orderBy(asc(customers.name), asc(jobs.closedAt));
  const company = await loadCompany(context.db, companyId);
  return {
    jobs: rows.map((row) => ({
      ...row,
      servedOn: row.closedAt ? localDate(row.closedAt, company.timeZone) : null,
    })),
  };
}

export async function createInvoice(
  context: AppContext,
  user: CurrentUser,
  input: { customerId: string; jobIds: string[] },
): Promise<{ invoice: { id: string } }> {
  const id = await context.db.transaction(async (tx) => {
    const customer = await requireCustomer(
      tx,
      user.companyId,
      input.customerId,
    );
    const picked = await tx
      .select()
      .from(jobs)
      .where(
        and(eq(jobs.companyId, user.companyId), inArray(jobs.id, input.jobIds)),
      )
      .orderBy(asc(jobs.closedAt))
      .for("update");
    if (picked.length !== new Set(input.jobIds).size) {
      throw badRequest("Check the marked fields.", {
        jobIds: "Choose jobs of this company.",
      });
    }
    for (const job of picked) {
      if (job.customerId !== customer.id) {
        throw badRequest("Check the marked fields.", {
          jobIds: `Job ${job.number} belongs to another customer.`,
        });
      }
      if (job.status !== "completed" && job.status !== "in_progress") {
        throw badRequest("Check the marked fields.", {
          jobIds: `Job ${job.number} is not done yet.`,
        });
      }
      const on = await liveInvoiceOfJob(tx, job.id);
      if (on) {
        throw conflict(
          `Job ${job.number} is on invoice ${invoiceLabel(on.number)} already.`,
          { jobIds: `Job ${job.number} is invoiced already.` },
          "job_invoiced",
        );
      }
    }
    const places = new Set(picked.map((job) => job.locationId));
    const company = await loadCompany(tx, user.companyId);
    const [invoice] = await tx
      .insert(invoices)
      .values({
        companyId: user.companyId,
        number: await takeNumber(tx, user.companyId, "invoice"),
        customerId: customer.id,
        locationId: places.size === 1 ? (picked[0]?.locationId ?? null) : null,
        taxRateBasisPoints:
          picked[0]?.taxRateBasisPoints ?? company.taxRateBasisPoints,
        createdBy: user.id,
        createdAt: context.now(),
      })
      .returning();
    if (!invoice) throw new Error("The invoice was not made.");
    await tx.insert(invoiceJobs).values(
      picked.map((job) => ({
        companyId: user.companyId,
        invoiceId: invoice.id,
        jobId: job.id,
        createdAt: context.now(),
      })),
    );
    const lines: Line[] = [];
    for (const job of picked) {
      for (const line of await jobLinesOf(tx, job.id)) {
        lines.push({ ...line, jobId: job.id });
      }
    }
    const stored = await storeLines(tx, invoice, lines);
    await noteOnJobs(
      context,
      tx,
      stored,
      {
        kind: "status",
        author: user,
        text: `Draft invoice ${invoiceLabel(stored.number)} made by the office: ${moneyLabel(stored.totalCents)}.`,
      },
      picked.map((job) => job.id),
    );
    return invoice.id;
  });
  return { invoice: { id } };
}

/** A draft can change its lines and its note. A sent invoice is voided. */
export async function updateInvoice(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { lines?: Line[]; note?: string | null },
) {
  await context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, user.companyId, id);
    if (invoice.status !== "draft") {
      throw conflict(
        "This invoice went to the customer. Void it and make a new one to change it.",
        undefined,
        "invoice_sent",
      );
    }
    if (input.lines) {
      const jobIds = new Set(
        (await jobsOfInvoice(tx, invoice)).map((job) => job.id),
      );
      const wrong = input.lines.findIndex(
        (line) => line.jobId !== null && !jobIds.has(line.jobId),
      );
      if (wrong >= 0) {
        throw badRequest("Check the marked fields.", {
          [`lines.${wrong}.jobId`]: "This job is not on the invoice.",
        });
      }
      await storeLines(tx, invoice, input.lines);
      await closePayPages(context, tx, invoice.id);
    }
    if (input.note !== undefined) {
      await tx
        .update(invoices)
        .set({ note: input.note })
        .where(eq(invoices.id, invoice.id));
    }
  });
  return readInvoice(context, user.companyId, id);
}

/* ---------- Reading for the office ---------- */

const VIEW_STATES: Record<string, PaymentState[]> = {
  unpaid: ["due", "part_paid", "overdue"],
  overdue: ["overdue"],
  draft: ["draft"],
  paid: ["paid"],
  void: ["void"],
};
export type InvoiceView =
  "unpaid" | "overdue" | "draft" | "paid" | "void" | "all";

export async function listInvoices(
  context: AppContext,
  companyId: string,
  filter: { view: InvoiceView; customerId?: string; q?: string },
) {
  const { db } = context;
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const rows = await db
    .select({
      invoice: invoices,
      customer: customers.name,
      place: locations.name,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(locations, eq(locations.id, invoices.locationId))
    .where(
      and(
        eq(invoices.companyId, companyId),
        filter.customerId
          ? eq(invoices.customerId, filter.customerId)
          : undefined,
        filter.q
          ? sql`(${customers.name} ilike ${`%${filter.q}%`} or ${locations.name} ilike ${`%${filter.q}%`} or ('INV-' || lpad(${invoices.number}::text, 4, '0')) ilike ${`%${filter.q}%`})`
          : undefined,
      ),
    )
    .orderBy(desc(invoices.number));
  const paid = await paidOf(
    db,
    rows.map((row) => row.invoice.id),
  );
  const reports = await reportStatesOf(
    db,
    rows.map((row) => row.invoice.id),
  );
  const all = rows.map((row) => ({
    ...summarize(row.invoice, paid.get(row.invoice.id), today),
    customer: row.customer,
    place: row.place,
    combined: row.invoice.locationId === null,
    jobs: reports.get(row.invoice.id) ?? [],
  }));
  const month = today.slice(0, 7);
  const [paidThisMonth] = await db
    .select({
      cents: sql<number>`coalesce(sum(${payments.amountCents} - ${takenBackCents} - ${givenBackCents}), 0)::int`,
    })
    .from(payments)
    .leftJoin(onlinePayments, eq(onlinePayments.paymentId, payments.id))
    .where(
      and(
        eq(payments.companyId, companyId),
        sql`to_char(${payments.paidAt} at time zone ${company.timeZone}, 'YYYY-MM') = ${month}`,
      ),
    );
  const [reportCounts] = await db
    .select({
      released: sql<number>`count(*) filter (where ${serviceReports.status} = 'sent')::int`,
      held: sql<number>`count(*) filter (where ${serviceReports.status} = 'held')::int`,
    })
    .from(serviceReports)
    .where(eq(serviceReports.companyId, companyId));
  const states = filter.view === "all" ? null : VIEW_STATES[filter.view];
  return {
    today,
    totals: {
      awaitingCents: all
        .filter((row) => ["due", "part_paid", "overdue"].includes(row.state))
        .reduce((sum, row) => sum + row.balanceCents, 0),
      overdueCount: all.filter((row) => row.state === "overdue").length,
      paidThisMonthCents: paidThisMonth?.cents ?? 0,
      reportsReleased: reportCounts?.released ?? 0,
      reportsHeld: reportCounts?.held ?? 0,
    },
    counts: Object.fromEntries(
      Object.entries(VIEW_STATES).map(([view, list]) => [
        view,
        all.filter((row) => list.includes(row.state)).length,
      ]),
    ) as Record<keyof typeof VIEW_STATES, number>,
    invoices: states ? all.filter((row) => states.includes(row.state)) : all,
  };
}

/** The jobs of each invoice with the state of their service report. */
async function reportStatesOf(executor: Executor, invoiceIds: string[]) {
  const result = new Map<
    string,
    {
      id: string;
      number: number;
      report: "none" | "in_progress" | "held" | "sent";
      reportSentAt: Date | null;
    }[]
  >();
  if (invoiceIds.length === 0) return result;
  const rows = await executor
    .select({
      invoiceId: invoiceJobs.invoiceId,
      id: jobs.id,
      number: jobs.number,
      report: serviceReports.status,
      reportSentAt: serviceReports.sentAt,
    })
    .from(invoiceJobs)
    .innerJoin(jobs, eq(jobs.id, invoiceJobs.jobId))
    .leftJoin(serviceReports, eq(serviceReports.jobId, jobs.id))
    .where(inArray(invoiceJobs.invoiceId, invoiceIds))
    .orderBy(asc(jobs.number));
  for (const row of rows) {
    const list = result.get(row.invoiceId) ?? [];
    list.push({
      id: row.id,
      number: row.number,
      report: row.report ?? "none",
      reportSentAt: row.reportSentAt,
    });
    result.set(row.invoiceId, list);
  }
  return result;
}

export async function readInvoice(
  context: AppContext,
  companyId: string,
  id: string,
) {
  const { db } = context;
  const invoice = await requireInvoice(db, companyId, id);
  const company = await loadCompany(db, companyId);
  const today = todayOf(context, company);
  const customer = await requireCustomer(db, companyId, invoice.customerId);
  const list = await jobsOfInvoice(db, invoice);
  const lines = await linesOfInvoice(db, invoice.id);
  const received = await db
    .select({
      id: payments.id,
      amountCents: payments.amountCents,
      method: payments.method,
      channel: payments.channel,
      reference: payments.reference,
      note: payments.note,
      paidAt: payments.paidAt,
      takenBy: users.name,
    })
    .from(payments)
    .leftJoin(users, eq(users.id, payments.takenBy))
    .where(eq(payments.invoiceId, invoice.id))
    .orderBy(asc(payments.paidAt), asc(payments.sequence));
  const paid = (await paidOf(db, [invoice.id])).get(invoice.id);
  const peopleIds = [invoice.sentBy, invoice.voidedBy].filter(
    (value): value is string => value !== null,
  );
  const people =
    peopleIds.length === 0
      ? []
      : await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, peopleIds));
  const nameOf = (userId: string | null) =>
    people.find((person) => person.id === userId)?.name ?? null;
  return {
    today,
    timeZone: company.timeZone,
    invoice: {
      ...summarize(invoice, paid, today),
      customerId: invoice.customerId,
      locationId: invoice.locationId,
      combined: invoice.locationId === null,
      subtotalCents: invoice.subtotalCents,
      taxCents: invoice.taxCents,
      taxRateBasisPoints: invoice.taxRateBasisPoints,
      termsDays: invoice.termsDays,
      terms: termsWords(invoice.termsDays ?? customer.termsDays),
      note: invoice.note,
      sentBy: nameOf(invoice.sentBy),
      voidedAt: invoice.voidedAt,
      voidedBy: nameOf(invoice.voidedBy),
      voidReason: invoice.voidReason,
      createdAt: invoice.createdAt,
    },
    customer: {
      id: customer.id,
      name: customer.name,
      billingName: customer.billingName,
      documentsEmail: customer.documentsEmail,
      termsDays: customer.termsDays,
      invoiceMode: customer.invoiceMode,
    },
    jobs: list.map((job) => ({
      id: job.id,
      number: job.number,
      status: job.status,
      description: job.description,
      place: job.place,
      address: `${job.address}, ${job.city}`,
      servedOn: job.closedAt ? localDate(job.closedAt, company.timeZone) : null,
      report: job.reportStatus ?? "none",
      reportSentAt: job.reportSentAt,
      gallons: job.reportGallons,
    })),
    lines,
    payments: received,
    online: {
      on: context.stripe !== null,
      payments: await onlineOfInvoice(db, invoice.id),
      savedCard: context.stripe
        ? await savedCardForInvoice(context, db, {
            customerId: invoice.customerId,
            live: context.stripe.live,
            visits: list,
          })
        : null,
    },
    recipients: await recipientsOf(db, invoice),
    paymentInstructions: company.paymentInstructions,
  };
}

export type InvoiceRecord = Awaited<ReturnType<typeof readInvoice>>;

/** What the PDF prints. */
export async function documentOf(
  context: Pick<AppContext, "stripe">,
  executor: Executor,
  company: Company,
  invoice: Invoice,
): Promise<InvoiceDocument> {
  const customer = await requireCustomer(
    executor,
    invoice.companyId,
    invoice.customerId,
  );
  const list = await jobsOfInvoice(executor, invoice);
  const lines = await linesOfInvoice(executor, invoice.id);
  const received = await executor
    .select()
    .from(payments)
    .where(eq(payments.invoiceId, invoice.id))
    .orderBy(asc(payments.paidAt), asc(payments.sequence));
  const paid = (await paidOf(executor, [invoice.id])).get(invoice.id);
  const paidCents = paid?.paidCents ?? 0;
  const balanceCents = Math.max(0, invoice.totalCents - paidCents);
  const billing = [
    customer.billingName && customer.billingName !== customer.name
      ? `${customer.name}, ${customer.billingName}`
      : customer.name,
    customer.billingAddress,
    [customer.billingCity, customer.billingState, customer.billingZip]
      .filter(Boolean)
      .join(", "),
  ]
    .filter(Boolean)
    .join("\n");
  return {
    label: invoiceLabel(invoice.number),
    status: invoice.status,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    termsDays: invoice.termsDays ?? customer.termsDays,
    billTo: billing,
    places: [
      ...new Set(
        list.map((job) => `${job.place}, ${job.address}, ${job.city}`),
      ),
    ],
    jobs: list.map(
      (job) =>
        `Job ${job.number}${job.closedAt ? `, ${dateLabel(localDate(job.closedAt, company.timeZone))}` : ""}: ${job.description}`,
    ),
    poNumbers: [
      ...new Set(
        list
          .map((job) => job.poNumber)
          .filter((value): value is string => Boolean(value)),
      ),
    ],
    lines,
    subtotalCents: invoice.subtotalCents,
    taxCents: invoice.taxCents,
    totalCents: invoice.totalCents,
    paidCents,
    refundedCents: paid?.refundedCents ?? 0,
    balanceCents,
    payOnline: canPayOnline(context, balanceCents),
    payments: received.map((row) => ({
      paidOn: localDate(row.paidAt, company.timeZone),
      method: row.method,
      amountCents: row.amountCents,
    })),
    note: invoice.note,
    reportHeld: company.holdReportUntilPaid,
  };
}

/** The PDF as it stands now, with what was paid. */
export async function readInvoicePdf(
  context: AppContext,
  companyId: string,
  id: string,
): Promise<{ name: string; type: "application/pdf"; data: Buffer }> {
  const invoice = await requireInvoice(context.db, companyId, id);
  const company = await loadCompany(context.db, companyId);
  const document = await documentOf(context, context.db, company, invoice);
  return {
    name: `Invoice ${document.label}.pdf`,
    type: "application/pdf",
    data: await invoicePdf(context, company, document),
  };
}

export type { InvoiceSummary };

/* ---------- What other modules start ---------- */

startSteps.push(async (context, tx, input) => {
  await ensureJobInvoice(context, tx, input);
});
lineSteps.push(followJobLines);
completionSteps.push((context, tx, input) =>
  invoiceOnCompletion(context, tx, {
    company: input.company,
    job: input.job,
    author: input.author,
    takePayment: input.takePayment,
  }),
);
