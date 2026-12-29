import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import {
  invoiceJobs,
  invoices,
  onlinePayments,
  payments,
} from "../../db/schema/index.ts";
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
  /** Received, less what a bank took back. Given back money still counts. */
  paidCents: number;
  /** Given back to the customer. It is not owed again. */
  refundedCents: number;
  /** On its way from a bank, or a saved card that is being charged. */
  pendingCents: number;
  lastMethod: PaymentMethod | null;
  lastPaidAt: Date | null;
};

/*
 * An online payment can be larger than what was recorded: the part that did
 * not fit the invoice. That part goes back first.
 */
const tooMuch = sql`(${onlinePayments.amountCents} - ${payments.amountCents})`;
/** The part of a payment its bank took back. Needs onlinePayments joined. */
export const takenBackCents = sql<number>`least(${payments.amountCents}, greatest(0, ${onlinePayments.disputedCents} - ${tooMuch}))`;
/** The part of a payment that was given back. Needs onlinePayments joined. */
export const givenBackCents = sql<number>`least(${payments.amountCents}, greatest(0, ${onlinePayments.refundedCents} - ${tooMuch}))`;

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
      paidCents: sql<number>`sum(${payments.amountCents} - ${takenBackCents})::int`,
      refundedCents: sql<number>`sum(${givenBackCents})::int`,
      lastPaidAt: sql<Date>`max(${payments.paidAt})`.mapWith(
        (value: string | Date) => new Date(value),
      ),
      lastMethod: sql<PaymentMethod>`(array_agg(${payments.method} order by ${payments.paidAt} desc, ${payments.sequence} desc))[1]`,
    })
    .from(payments)
    .leftJoin(onlinePayments, eq(onlinePayments.paymentId, payments.id))
    .where(inArray(payments.invoiceId, [...invoiceIds]))
    .groupBy(payments.invoiceId);
  for (const { invoiceId, ...row } of rows) {
    result.set(invoiceId, { ...row, pendingCents: 0 });
  }
  const pending = await executor
    .select({
      invoiceId: onlinePayments.invoiceId,
      cents: sql<number>`sum(${onlinePayments.amountCents})::int`,
    })
    .from(onlinePayments)
    .where(
      and(
        inArray(onlinePayments.invoiceId, [...invoiceIds]),
        eq(onlinePayments.status, "processing"),
      ),
    )
    .groupBy(onlinePayments.invoiceId);
  for (const { invoiceId, cents } of pending) {
    const paid = result.get(invoiceId) ?? {
      paidCents: 0,
      refundedCents: 0,
      lastMethod: null,
      lastPaidAt: null,
    };
    result.set(invoiceId, { ...paid, pendingCents: cents });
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
  refundedCents: number;
  balanceCents: number;
  /** A payment for the whole balance is on its way: nobody needs to pay. */
  onItsWay: boolean;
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
  const refundedCents = paid?.refundedCents ?? 0;
  const balanceCents = Math.max(0, invoice.totalCents - paidCents);
  const onItsWay =
    invoice.status !== "void" &&
    balanceCents > 0 &&
    (paid?.pendingCents ?? 0) >= balanceCents;
  const state = paymentStateOf(invoice, paidCents, today, onItsWay);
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
        paidCents,
        refundedCents,
        onItsWay,
      },
      today,
    ),
    totalCents: invoice.totalCents,
    paidCents,
    refundedCents,
    balanceCents,
    onItsWay,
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
