import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import { invoiceJobs, invoices, payments } from "../../db/schema/index.ts";
import type { DateString } from "../../lib/dates.ts";
import {
  invoiceLabel,
  paymentStateOf,
  paymentWords,
  type PaymentMethod,
  type PaymentState,
} from "./rules.ts";

/*
 * What the job card, the Done screen and the lists need to know about an
 * invoice. Kept apart from the service, so other modules can read it
 * without importing it.
 */

export type Paid = {
  paidCents: number;
  lastMethod: PaymentMethod | null;
  lastPaidAt: Date | null;
};

/** The money received on each invoice. */
export async function paidOf(
  executor: Executor,
  invoiceIds: readonly string[],
): Promise<Map<string, Paid>> {
  const result = new Map<string, Paid>();
  if (invoiceIds.length === 0) return result;
  const rows = await executor
    .select({
      invoiceId: payments.invoiceId,
      paidCents: sql<number>`sum(${payments.amountCents})::int`,
      lastPaidAt: sql<Date>`max(${payments.paidAt})`.mapWith(
        (value: string | Date) => new Date(value),
      ),
      lastMethod: sql<PaymentMethod>`(array_agg(${payments.method} order by ${payments.paidAt} desc, ${payments.sequence} desc))[1]`,
    })
    .from(payments)
    .where(inArray(payments.invoiceId, [...invoiceIds]))
    .groupBy(payments.invoiceId);
  for (const row of rows) {
    result.set(row.invoiceId, {
      paidCents: row.paidCents,
      lastMethod: row.lastMethod,
      lastPaidAt: row.lastPaidAt,
    });
  }
  return result;
}

export type InvoiceSummary = {
  id: string;
  number: number;
  label: string;
  status: "draft" | "sent" | "void";
  state: PaymentState;
  stateText: string;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  issuedOn: DateString | null;
  dueOn: DateString | null;
  sentAt: Date | null;
  heldUntil: Date | null;
  lastMethod: PaymentMethod | null;
  lastPaidAt: Date | null;
};

export function summarize(
  invoice: typeof invoices.$inferSelect,
  paid: Paid | undefined,
  today: DateString,
): InvoiceSummary {
  const paidCents = paid?.paidCents ?? 0;
  const balanceCents = Math.max(0, invoice.totalCents - paidCents);
  const state = paymentStateOf(invoice, paidCents, today);
  return {
    id: invoice.id,
    number: invoice.number,
    label: invoiceLabel(invoice.number),
    status: invoice.status,
    state,
    stateText: paymentWords(
      state,
      {
        dueOn: invoice.dueOn,
        balanceCents,
        lastMethod: paid?.lastMethod ?? null,
      },
      today,
    ),
    totalCents: invoice.totalCents,
    paidCents,
    balanceCents,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    sentAt: invoice.sentAt,
    heldUntil: invoice.heldUntil,
    lastMethod: paid?.lastMethod ?? null,
    lastPaidAt: paid?.lastPaidAt ?? null,
  };
}

/** The invoice a job is on now, if any. A void one does not count. */
export async function liveInvoiceOfJob(executor: Executor, jobId: string) {
  const [row] = await executor
    .select({ invoice: invoices })
    .from(invoiceJobs)
    .innerJoin(invoices, eq(invoices.id, invoiceJobs.invoiceId))
    .where(and(eq(invoiceJobs.jobId, jobId), eq(invoiceJobs.live, true)))
    .orderBy(desc(invoices.createdAt))
    .limit(1);
  return row?.invoice ?? null;
}

/** The invoice of a job, as the job card shows it. */
export async function billingOfJob(
  executor: Executor,
  jobId: string,
  today: DateString,
): Promise<InvoiceSummary | null> {
  const invoice = await liveInvoiceOfJob(executor, jobId);
  if (!invoice) return null;
  const paid = await paidOf(executor, [invoice.id]);
  return summarize(invoice, paid.get(invoice.id), today);
}
