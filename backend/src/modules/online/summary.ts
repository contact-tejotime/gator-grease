import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import {
  onlinePayments,
  onlineRefunds,
  savedCards,
  users,
} from "../../db/schema/index.ts";

/*
 * What the pages show about online payments. Kept apart from the service, so
 * the invoices can read it without importing it.
 */

export type OnlinePayment = typeof onlinePayments.$inferSelect;
export type SavedCard = typeof savedCards.$inferSelect;

/** What can still be given back of a payment. */
export function refundableCents(
  payment: Pick<
    OnlinePayment,
    "status" | "dispute" | "amountCents" | "disputedCents"
  >,
  refunds: readonly { status: string; amountCents: number }[],
): number {
  // While a bank asks for the money, giving it back too would pay it twice.
  if (payment.status !== "paid" || payment.dispute === "open") return 0;
  const back = refunds
    .filter((refund) => refund.status !== "failed")
    .reduce((sum, refund) => sum + refund.amountCents, 0);
  return Math.max(0, payment.amountCents - payment.disputedCents - back);
}

/** The tries to pay an invoice online that came to something, oldest first. */
export async function onlineOfInvoice(executor: Executor, invoiceId: string) {
  const rows = await executor
    .select()
    .from(onlinePayments)
    .where(
      and(
        eq(onlinePayments.invoiceId, invoiceId),
        // A page that was only opened, or closed again, says nothing.
        ne(onlinePayments.status, "open"),
        ne(onlinePayments.status, "expired"),
      ),
    )
    .orderBy(asc(onlinePayments.createdAt));
  if (rows.length === 0) return [];
  const refunds = await executor
    .select({
      id: onlineRefunds.id,
      onlinePaymentId: onlineRefunds.onlinePaymentId,
      createdAt: onlineRefunds.createdAt,
      status: onlineRefunds.status,
      amountCents: onlineRefunds.amountCents,
      reason: onlineRefunds.reason,
      madeBy: users.name,
    })
    .from(onlineRefunds)
    .leftJoin(users, eq(users.id, onlineRefunds.madeBy))
    .where(
      inArray(
        onlineRefunds.onlinePaymentId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(onlineRefunds.createdAt));
  return rows.map((row) => {
    const own = refunds
      .filter((refund) => refund.onlinePaymentId === row.id)
      .map(({ id, createdAt, status, amountCents, reason, madeBy }) => ({
        id,
        createdAt,
        status,
        amountCents,
        reason,
        madeBy,
      }));
    return {
      id: row.id,
      createdAt: row.createdAt,
      paymentId: row.paymentId,
      kind: row.kind,
      status: row.status,
      live: row.live,
      amountCents: row.amountCents,
      method: row.method,
      label: row.label,
      reason: row.reason,
      problem: row.problem,
      dispute: row.dispute,
      disputedCents: row.disputedCents,
      refundedCents: row.refundedCents,
      refundableCents: refundableCents(row, own),
      refunds: own,
    };
  });
}

/** The card a customer agreed to have charged, if there is one. */
export async function savedCardOf(
  executor: Executor,
  customerId: string,
  live: boolean,
): Promise<SavedCard | null> {
  const [card] = await executor
    .select()
    .from(savedCards)
    .where(
      and(
        eq(savedCards.customerId, customerId),
        eq(savedCards.live, live),
        isNull(savedCards.removedAt),
      ),
    );
  return card ?? null;
}

/** What a page may show of a saved card. */
export const cardView = (card: SavedCard) => ({
  label: card.label,
  expiry:
    card.expiryMonth && card.expiryYear
      ? `${String(card.expiryMonth).padStart(2, "0")}/${card.expiryYear}`
      : null,
  agreedAt: card.agreedAt,
});

/**
 * The customer agreed to be charged for the visits after the agreement. A
 * visit that is being completed now has no closing time yet.
 */
export const coversVisits = (
  { now }: Pick<AppContext, "now">,
  card: SavedCard,
  visits: readonly { closedAt: Date | null }[],
) => visits.every((visit) => (visit.closedAt ?? now()) > card.agreedAt);

/** The saved card on the invoice page, and whether it may pay this invoice. */
export async function savedCardForInvoice(
  context: Pick<AppContext, "now">,
  executor: Executor,
  input: {
    customerId: string;
    live: boolean;
    visits: readonly { closedAt: Date | null }[];
  },
) {
  const card = await savedCardOf(executor, input.customerId, input.live);
  if (!card) return null;
  return {
    ...cardView(card),
    coversVisits: coversVisits(context, card, input.visits),
  };
}
