import { eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import { jobs, quotes, users } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { badRequest, conflict } from "../../lib/errors.ts";
import { moneyLabel } from "../../lib/money.ts";
import {
  quoteAccepted,
  quoteAcceptedCopy,
  quoteQuestion,
  quoteReady,
} from "../../messages/templates.ts";
import { quotePdf } from "../../pdf/quote.ts";
import {
  customerContact,
  loadCompany,
  type Company,
} from "../company/company.ts";
import { saveFile } from "../files/service.ts";
import { setStatus } from "../jobs/actions.ts";
import { writeDiary } from "../jobs/diary.ts";
import { tellCustomer, type Delivery } from "../jobs/notify.ts";
import {
  lockJob,
  lockOpenJob,
  quoteOf,
  readJob,
  type Job,
  type JobRecord,
} from "../jobs/service.ts";
import { createRecordLink, openRecordLink } from "../links/service.ts";

/* ---------- The office ---------- */

/** Sends the quote with its link and PDF, or sends it again. */
export async function sendQuote(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: { email: string | null; mobile: string | null },
): Promise<{ url: string; sent: Delivery[] }> {
  const { companyId } = user;
  return context.db.transaction(async (tx) => {
    const job = await lockOpenJob(tx, companyId, id);
    if (job.status !== "draft" && job.status !== "quote") {
      throw conflict("This job does not need a quote anymore.");
    }
    const before = await readJob({ db: tx }, companyId, id);
    if (before.lines.length === 0 || before.totalCents <= 0) {
      throw badRequest("Add a price before you send the quote.");
    }
    const sentAt = context.now();
    await tx
      .insert(quotes)
      .values({
        companyId,
        jobId: id,
        sentAt,
        sentBy: user.id,
        createdAt: sentAt,
      })
      .onConflictDoUpdate({
        target: quotes.jobId,
        set: { sentAt, sentBy: user.id },
      });
    if (job.status === "draft") {
      await setStatus(context, tx, job, "quote", user, "Quote made.", {
        source: "quote",
      });
    }
    const company = await loadCompany(tx, companyId);
    const record = await readJob({ db: tx }, companyId, id);
    const url = await createRecordLink(context, tx, {
      companyId,
      purpose: "quote",
      recordId: id,
    });
    const pdf = await saveQuotePdf(context, tx, company, record, "Quote");
    const sent = await tellCustomer(context, tx, {
      company,
      jobId: id,
      author: user,
      what: "Quote sent",
      content: quoteReady({
        company: company.name,
        name: record.customer.billingName ?? record.customer.name,
        place: record.location.name,
        total: moneyLabel(record.totalCents),
        eachVisit: job.frequency !== null,
        url,
      }),
      emails: [input.email],
      mobile: input.mobile,
      attachments: [pdf.id],
    });
    return { url, sent };
  });
}

async function saveQuotePdf(
  context: AppContext,
  tx: Transaction,
  company: Company,
  record: JobRecord,
  title: string,
) {
  return saveFile(context, tx, {
    companyId: company.id,
    uploadedBy: null,
    data: await quotePdf(context, company, record),
    type: "application/pdf",
    originalName: `${title} ${record.job.number} ${record.customer.name}.pdf`,
  });
}

/** A fresh link, for the office to hand over by itself. */
export async function makeQuoteLink(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<{ url: string }> {
  if (!(await quoteOf(context.db, id))) {
    throw conflict("Send the quote first.");
  }
  return {
    url: await createRecordLink(context, context.db, {
      companyId: user.companyId,
      purpose: "quote",
      recordId: id,
    }),
  };
}

/* ---------- The customer, with the link ---------- */

async function openQuote(context: AppContext, token: string) {
  const { companyId, recordId } = await openRecordLink(context, "quote", token);
  const [company, record] = await Promise.all([
    loadCompany(context.db, companyId),
    readJob(context, companyId, recordId),
  ]);
  return { company, record };
}

/** What the customer sees. Nothing about costs, notes or other jobs. */
export async function readQuote(context: AppContext, token: string) {
  const { company, record } = await openQuote(context, token);
  const { job, customer, location, quote } = record;
  return {
    company: customerContact(company),
    number: job.number,
    customer: customer.name,
    place: `${location.name}, ${location.address}, ${location.city}`,
    description: job.description,
    frequency: job.frequency,
    lines: record.lines.map(({ description, quantity, unitPriceCents }) => ({
      description,
      quantity,
      unitPriceCents,
    })),
    subtotalCents: record.subtotalCents,
    taxCents: record.taxCents,
    totalCents: record.totalCents,
    sentAt: quote?.sentAt ?? null,
    acceptedAt: quote?.acceptedAt ?? null,
    acceptedName: quote?.acceptedName ?? null,
    preferredTime: job.preferredTime,
    /** open: can be accepted. closed: withdrawn, or no longer needed. */
    state: quote?.acceptedAt
      ? ("accepted" as const)
      : job.status === "quote"
        ? ("open" as const)
        : ("closed" as const),
  };
}

/** The signed PDF once there is one, the current quote before that. */
export async function readQuotePdf(
  context: AppContext,
  token: string,
): Promise<{ name: string; data: Buffer }> {
  const { company, record } = await openQuote(context, token);
  return {
    name: `Quote ${record.job.number}.pdf`,
    data: await quotePdf(context, company, record),
  };
}

/** Runs after acceptance, inside its transaction. Module 4 adds a contract. */
type AfterAccept = (
  context: AppContext,
  tx: Transaction,
  job: Job,
) => Promise<void>;
export const afterAccept: AfterAccept[] = [];

export async function acceptQuote(
  context: AppContext,
  token: string,
): Promise<void> {
  const { companyId, recordId } = await openRecordLink(context, "quote", token);
  await context.db.transaction(async (tx) => {
    const job = await lockJob(tx, companyId, recordId);
    const quote = await quoteOf(tx, job.id);
    // A second tap on Accept is not an error.
    if (quote?.acceptedAt) return;
    if (!quote || job.status !== "quote") {
      throw conflict(
        "This quote cannot be accepted anymore. Call us, and we will help.",
        undefined,
        "quote_closed",
      );
    }
    const company = await loadCompany(tx, companyId);
    const { customer } = await readJob({ db: tx }, companyId, job.id);
    const name = customer.billingName ?? customer.name;
    await tx
      .update(quotes)
      .set({ acceptedAt: context.now(), acceptedName: name })
      .where(eq(quotes.id, quote.id));
    await setStatus(
      context,
      tx,
      job,
      "work_order",
      { name },
      "Accepted the quote online. The job is a work order now.",
    );
    const record = await readJob({ db: tx }, companyId, job.id);
    const signed = await saveQuotePdf(
      context,
      tx,
      company,
      record,
      "Accepted quote",
    );
    await tx
      .update(quotes)
      .set({ signedFileId: signed.id })
      .where(eq(quotes.id, quote.id));
    for (const step of afterAccept) await step(context, tx, job);

    const words = {
      company: company.name,
      name,
      number: job.number,
      place: record.location.name,
      total: moneyLabel(record.totalCents),
    };
    await tellCustomer(context, tx, {
      company,
      jobId: job.id,
      author: { name: "System" },
      what: "Copy of the accepted quote sent",
      content: quoteAcceptedCopy(words),
      emails: [record.customer.documentsEmail],
      attachments: [signed.id],
    });
    await tellSender(context, tx, company, quote.sentBy, job, (url) =>
      quoteAccepted({ ...words, customer: record.customer.name, url }),
    );
  });
}

/** Tells the person who sent the quote, by email. */
async function tellSender(
  context: AppContext,
  tx: Transaction,
  company: Company,
  sentBy: string | null,
  job: Job,
  content: (url: string) => ReturnType<typeof quoteAccepted>,
): Promise<void> {
  if (!sentBy) return;
  const [sender] = await tx.select().from(users).where(eq(users.id, sentBy));
  if (sender?.status !== "active") return;
  await context.messenger.send(tx, {
    companyId: company.id,
    company: company.name,
    channel: "email",
    to: sender.email,
    userId: sender.id,
    content: content(`${context.config.adminUrl}/jobs/${job.id}`),
  });
}

export async function askQuestion(
  context: AppContext,
  token: string,
  text: string,
): Promise<void> {
  const { companyId, recordId } = await openRecordLink(context, "quote", token);
  await context.db.transaction(async (tx) => {
    const record = await readJob({ db: tx }, companyId, recordId);
    const { job, customer, quote } = record;
    const company = await loadCompany(tx, companyId);
    await writeDiary(context, tx, {
      companyId,
      jobId: job.id,
      kind: "customer",
      author: { name: customer.billingName ?? customer.name },
      text: `Asked about the quote: ${text}`,
    });
    await tellSender(context, tx, company, quote?.sentBy ?? null, job, (url) =>
      quoteQuestion({
        company: company.name,
        customer: customer.name,
        number: job.number,
        text,
        url,
      }),
    );
  });
}

export async function choosePreferredTime(
  context: AppContext,
  token: string,
  preferredTime: NonNullable<Job["preferredTime"]>,
): Promise<void> {
  const { companyId, recordId } = await openRecordLink(context, "quote", token);
  await context.db.transaction(async (tx) => {
    const job = await lockJob(tx, companyId, recordId);
    if (job.preferredTime === preferredTime) return;
    await tx.update(jobs).set({ preferredTime }).where(eq(jobs.id, job.id));
    await writeDiary(context, tx, {
      companyId,
      jobId: job.id,
      kind: "customer",
      author: { name: (await quoteOf(tx, job.id))?.acceptedName ?? "Customer" },
      text: `Best time for a visit: ${preferredTime === "any" ? "any time" : preferredTime}.`,
    });
  });
}
