import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import { onlinePayments, onlineRefunds, users } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { dateLabel, localDate } from "../../lib/dates.ts";
import { ApiError, badRequest, conflict, notFound } from "../../lib/errors.ts";
import { moneyLabel } from "../../lib/money.ts";
import { refundMade } from "../../messages/templates.ts";
import { loadCompany, type Company } from "../company/company.ts";
import { invoiceLabel } from "../invoices/rules.ts";
import {
  lockInvoice,
  noteOnJobs,
  recipientsOf,
  tellAboutInvoice,
  type Invoice,
} from "../invoices/service.ts";
import { SYSTEM, type Author } from "../jobs/diary.ts";
import { createRecordLink } from "../links/service.ts";
import { raiseProblem } from "./problems.ts";
import { StripeProblem, type StripeNews } from "./stripe.ts";
import { refundableCents, type OnlinePayment } from "./summary.ts";

/*
 * Money that goes back to the customer: a refund the office makes here or on
 * Stripe's site, or a dispute, where the customer's bank asks for it. After a
 * refund nothing is owed. After a lost dispute the invoice is due again.
 */

const MINUTE = 60_000;

async function refundsOf(tx: Transaction, onlinePaymentId: string) {
  const rows = await tx
    .select({ refund: onlineRefunds, person: users.name })
    .from(onlineRefunds)
    .leftJoin(users, eq(users.id, onlineRefunds.madeBy))
    .where(eq(onlineRefunds.onlinePaymentId, onlinePaymentId))
    .orderBy(asc(onlineRefunds.createdAt));
  return rows.map(({ refund, person }) => ({
    ...refund,
    author:
      refund.madeBy && person
        ? ({ id: refund.madeBy, name: person } satisfies Author)
        : SYSTEM,
  }));
}

/** Locks the invoice first, then its online payment. */
async function lockPayment(
  tx: Transaction,
  row: Pick<OnlinePayment, "id" | "companyId" | "invoiceId">,
): Promise<{ invoice: Invoice; payment: OnlinePayment }> {
  const invoice = await lockInvoice(tx, row.companyId, row.invoiceId);
  const [payment] = await tx
    .select()
    .from(onlinePayments)
    .where(
      and(
        eq(onlinePayments.id, row.id),
        eq(onlinePayments.invoiceId, invoice.id),
      ),
    )
    .for("update");
  if (!payment) throw notFound("This online payment does not exist.");
  return { invoice, payment };
}

/* ---------- Refunds ---------- */

/** The office gives money back, all of it or a part. */
export async function refundPayment(
  context: AppContext,
  user: CurrentUser,
  invoiceId: string,
  input: { onlinePaymentId: string; amountCents: number; reason: string },
): Promise<void> {
  const { stripe } = context;
  if (!stripe) throw notFound("Online payment is not available.");
  const row = {
    id: input.onlinePaymentId,
    companyId: user.companyId,
    invoiceId,
  };
  const asked = await context.db.transaction(async (tx) => {
    const { payment } = await lockPayment(tx, row);
    if (payment.live !== stripe.live || !payment.intentId) {
      throw conflict(
        "This payment was made with another Stripe account. Give it back on Stripe's site.",
        undefined,
        "other_account",
      );
    }
    const refunds = await refundsOf(tx, payment.id);
    if (refunds.some((refund) => refund.status === "asked")) {
      throw conflict(
        "The last refund is still waiting for Stripe's answer. Try again in a few minutes.",
        undefined,
        "refund_waits",
      );
    }
    if (payment.dispute === "open") {
      throw conflict(
        "The customer's bank is asking for this money already. Answer that on Stripe's site.",
        undefined,
        "disputed",
      );
    }
    const most = refundableCents(payment, refunds);
    if (input.amountCents > most) {
      throw badRequest("Check the marked fields.", {
        amountCents:
          most > 0
            ? `You can give back at most ${moneyLabel(most)}.`
            : "There is nothing left to give back.",
      });
    }
    const [refund] = await tx
      .insert(onlineRefunds)
      .values({
        companyId: user.companyId,
        onlinePaymentId: payment.id,
        status: "asked",
        amountCents: input.amountCents,
        reason: input.reason,
        madeBy: user.id,
        createdAt: context.now(),
      })
      .returning({ id: onlineRefunds.id });
    if (!refund) throw new Error("The refund was not saved.");
    // Whatever happens to this request, the timed check looks what became of it.
    await tx
      .update(onlinePayments)
      .set({ nextCheckAt: new Date(context.now().getTime() + 3 * MINUTE) })
      .where(eq(onlinePayments.id, payment.id));
    return { id: refund.id, intentId: payment.intentId };
  });
  try {
    await stripe.refund({
      rowId: asked.id,
      intentId: asked.intentId,
      amountCents: input.amountCents,
    });
  } catch (error) {
    if (!(error instanceof StripeProblem)) throw error;
    if (error.kind === "unreachable") {
      throw new ApiError(
        503,
        "refund_unknown",
        "Stripe did not answer. Do not try again now: in a few minutes this page shows whether the money went back.",
      );
    }
    await context.db
      .update(onlineRefunds)
      .set({ status: "failed" })
      .where(eq(onlineRefunds.id, asked.id));
    throw conflict(
      `Stripe did not make the refund: ${error.message}`,
      undefined,
      "refund_refused",
    );
  }
  await followRefunds(context, row.id);
}

/**
 * Brings the refunds of a payment in line with Stripe's list. A refund made on
 * Stripe's site comes in this way too.
 */
export async function followRefunds(
  context: AppContext,
  id: string,
): Promise<void> {
  const { stripe } = context;
  const [row] = await context.db
    .select()
    .from(onlinePayments)
    .where(eq(onlinePayments.id, id));
  if (!stripe || !row?.intentId || row.status !== "paid") return;
  if (row.live !== stripe.live) return;
  const asked = context.now();
  const list = await stripe.readRefunds(row.intentId);

  await context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, row.companyId);
    const { invoice, payment } = await lockPayment(tx, row);
    const known = await refundsOf(tx, payment.id);
    for (const facts of list) {
      const mine = known.find(
        (refund) =>
          refund.refundId === facts.refundId || refund.id === facts.rowId,
      );
      const { refundId, status, amountCents } = facts;
      if (mine) {
        if (mine.status === status && mine.refundId === refundId) continue;
        await tx
          .update(onlineRefunds)
          .set({ refundId, status })
          .where(eq(onlineRefunds.id, mine.id));
      } else {
        await tx.insert(onlineRefunds).values({
          companyId: row.companyId,
          onlinePaymentId: row.id,
          refundId,
          status,
          amountCents,
          createdAt: context.now(),
        });
      }
      const told = mine !== undefined && mine.status !== "asked";
      if (status !== "failed" && !told) {
        await tellOfRefund(context, tx, {
          company,
          invoice,
          payment,
          amountCents,
          reason: mine?.reason ?? null,
          author: mine?.author ?? SYSTEM,
        });
      }
      if (status === "failed" && told) {
        await raiseProblem(context, tx, {
          company,
          invoice,
          rowId: row.id,
          problem: `The refund of ${moneyLabel(amountCents)} did not arrive, and the money is back at Stripe. Pay the customer back another way.`,
        });
      }
    }
    // Asked for some minutes ago and not on Stripe's list: it never got there.
    for (const refund of known) {
      if (refund.status !== "asked") continue;
      if (list.some((facts) => facts.rowId === refund.id)) continue;
      if (asked.getTime() - refund.createdAt.getTime() < 2 * MINUTE) continue;
      await tx
        .update(onlineRefunds)
        .set({ status: "failed" })
        .where(eq(onlineRefunds.id, refund.id));
    }

    const now = await refundsOf(tx, payment.id);
    const refundedCents = now
      .filter(
        (refund) => refund.status === "pending" || refund.status === "done",
      )
      .reduce((sum, refund) => sum + refund.amountCents, 0);
    const recorded = await recordedCents(tx, payment);
    const settled =
      payment.dispute === null &&
      refundedCents > payment.refundedCents &&
      refundedCents >= payment.amountCents - recorded;
    await tx
      .update(onlinePayments)
      .set({
        refundedCents,
        // The money that came in too much is back where it belongs.
        ...(settled && { problem: null }),
        nextCheckAt: now.some((refund) => refund.status === "asked")
          ? new Date(context.now().getTime() + 3 * MINUTE)
          : now.some((refund) => refund.status === "pending")
            ? new Date(context.now().getTime() + 12 * 60 * MINUTE)
            : null,
      })
      .where(eq(onlinePayments.id, payment.id));
  });
}

/** What of an online payment is on the invoice. The rest came in too much. */
async function recordedCents(
  tx: Transaction,
  payment: OnlinePayment,
): Promise<number> {
  const { paymentId } = payment;
  if (!paymentId) return 0;
  const recorded = await tx.query.payments.findFirst({
    where: (table, { eq: is }) => is(table.id, paymentId),
    columns: { amountCents: true },
  });
  return recorded?.amountCents ?? 0;
}

async function tellOfRefund(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    payment: OnlinePayment;
    amountCents: number;
    reason: string | null;
    author: Author;
  },
): Promise<void> {
  const { company, invoice, payment, author } = input;
  const label = invoiceLabel(invoice.number);
  const amount = moneyLabel(input.amountCents);
  const to =
    payment.label ??
    (payment.method === "bank_transfer" ? "your bank account" : "your card");
  await noteOnJobs(context, tx, invoice, {
    kind: "status",
    author,
    text: `Refund of ${amount} for invoice ${label} to ${to}${input.reason ? `: ${input.reason}` : ", made on Stripe's site."}`,
  });
  const recipients = await recipientsOf(tx, invoice);
  await tellAboutInvoice(context, tx, {
    company,
    invoice,
    author,
    what: `Refund of ${amount} for invoice ${label} told`,
    content: refundMade({
      company: company.name,
      name: recipients.name,
      label,
      amount,
      to,
      bank: payment.method === "bank_transfer",
      url: await createRecordLink(context, tx, {
        companyId: invoice.companyId,
        purpose: "invoice",
        recordId: invoice.id,
      }),
    }),
    emails: recipients.emails,
    mobile: null,
  });
}

/* ---------- Disputes ---------- */

/**
 * The customer's bank asks for the money back, or has decided. Messages can
 * come twice and in any order: a decision is never undone by an older one.
 */
export async function writeDispute(
  context: AppContext,
  id: string,
  news: Extract<StripeNews, { kind: "dispute" }>,
): Promise<void> {
  const [row] = await context.db
    .select()
    .from(onlinePayments)
    .where(eq(onlinePayments.id, id));
  if (!row) return;
  await context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, row.companyId);
    const { invoice, payment } = await lockPayment(tx, row);
    const { dispute } = payment;
    if (dispute === "won" || dispute === "lost" || dispute === news.status) {
      return;
    }
    const amount = moneyLabel(news.amountCents);
    await tx
      .update(onlinePayments)
      .set({
        dispute: news.status,
        disputedCents: news.status === "lost" ? news.amountCents : 0,
        ...(news.status === "won" && { problem: null }),
      })
      .where(eq(onlinePayments.id, payment.id));
    if (news.status === "won") {
      await noteOnJobs(context, tx, invoice, {
        kind: "status",
        author: SYSTEM,
        text: `The customer's bank asked for ${amount} of invoice ${invoiceLabel(invoice.number)} back. It is decided: the money stays with you.`,
      });
      return;
    }
    const until = news.answerBy
      ? ` by ${dateLabel(localDate(new Date(news.answerBy), company.timeZone))}`
      : "";
    await raiseProblem(context, tx, {
      company,
      invoice,
      rowId: payment.id,
      problem:
        news.status === "open"
          ? `The customer's bank asks for ${amount} back. Answer it on Stripe's site${until}.`
          : `The customer's bank took ${amount} back. The invoice is due again.`,
    });
  });
}
