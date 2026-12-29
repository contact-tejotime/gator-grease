import { and, desc, eq, isNull } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import {
  customers,
  onlinePayments,
  savedCards,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { notFound } from "../../lib/errors.ts";
import { moneyLabel } from "../../lib/money.ts";
import type { Company } from "../company/company.ts";
import type { Customer } from "../customers/service.ts";
import { invoiceLabel, LEAST_ONLINE_CENTS } from "../invoices/rules.ts";
import {
  chargeSteps,
  issue,
  jobsOfInvoice,
  lockInvoice,
  noteOnJobs,
  type Invoice,
} from "../invoices/service.ts";
import { paidOf } from "../invoices/summary.ts";
import { SYSTEM, type Author } from "../jobs/diary.ts";
import {
  StripeProblem,
  type CardFacts,
  type PaymentFacts,
  type StripeGateway,
} from "./stripe.ts";
import {
  coversVisits,
  savedCardOf,
  type OnlinePayment,
  type SavedCard,
} from "./summary.ts";

/*
 * The card a customer saved while paying, charged after each later visit. We
 * keep Stripe's number of it and the words the customer agreed to.
 */

const MINUTE = 60_000;
/** Stripe remembers a try for 24 hours. After that a new one could charge twice. */
const GIVE_UP_AFTER = 23 * 60 * MINUTE;

/** The words next to the box, on Stripe's page, and kept as the agreement. */
export const saveCardWords = (company: Pick<Company, "name">) =>
  `Save this card. ${company.name} charges it after each later visit and sends a receipt. You can stop this at any time by telling us.`;

/** Runs a call with the customer's number at Stripe. Makes one when there is none. */
export async function stripeCustomerFor<T>(
  { db }: AppContext,
  stripe: StripeGateway,
  customer: Customer,
  use: (stripeCustomerId: string) => Promise<T>,
): Promise<T> {
  const [known] = await db
    .select({ id: savedCards.stripeCustomerId })
    .from(savedCards)
    .where(
      and(
        eq(savedCards.customerId, customer.id),
        eq(savedCards.live, stripe.live),
      ),
    )
    .orderBy(desc(savedCards.createdAt))
    .limit(1);
  if (known) {
    try {
      return await use(known.id);
    } catch (error) {
      // Saved with another Stripe account: this one starts anew.
      if (
        !(error instanceof StripeProblem) ||
        error.kind !== "unknown_record"
      ) {
        throw error;
      }
    }
  }
  return use(
    await stripe.createCustomer({
      customerId: customer.id,
      name: customer.name,
      email: customer.documentsEmail,
    }),
  );
}

/** One change of a customer's card at a time. */
async function lockCustomer(
  tx: Transaction,
  companyId: string,
  customerId: string,
): Promise<void> {
  const [customer] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(eq(customers.companyId, companyId), eq(customers.id, customerId)),
    )
    .for("no key update");
  if (!customer) throw notFound("This customer does not exist.");
}

/** Takes a card out of use. Stripe forgets it right after. */
async function retire(
  context: AppContext,
  tx: Transaction,
  card: SavedCard,
  removedBy: string | null,
): Promise<void> {
  await tx
    .update(savedCards)
    .set({ removedAt: context.now(), removedBy })
    .where(eq(savedCards.id, card.id));
  await context.queue.send(tx, "forget-card", {
    stripeCardId: card.stripeCardId,
  });
}

/** Keeps the card the customer just paid with, in place of an older one. */
export async function keepCard(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    row: OnlinePayment;
    card: CardFacts & { label: string };
  },
): Promise<void> {
  const { company, invoice, row, card } = input;
  await lockCustomer(tx, company.id, invoice.customerId);
  const old = await savedCardOf(tx, invoice.customerId, row.live);
  if (old) await retire(context, tx, old, null);
  await tx.insert(savedCards).values({
    companyId: company.id,
    customerId: invoice.customerId,
    live: row.live,
    ...card,
    agreedText: row.saveCardText ?? "",
    // They ticked the box when they opened Stripe's page.
    agreedAt: row.createdAt,
    createdAt: context.now(),
  });
  await noteOnJobs(context, tx, invoice, {
    kind: "status",
    author: { name: "Customer, online" },
    text: `Card saved for later visits: ${card.label}.`,
  });
}

/** The office or the customer takes the card back. It is not charged again. */
export async function removeSavedCard(
  context: AppContext,
  user: CurrentUser,
  customerId: string,
): Promise<void> {
  await context.db.transaction(async (tx) => {
    await lockCustomer(tx, user.companyId, customerId);
    const cards = await tx
      .select()
      .from(savedCards)
      .where(
        and(
          eq(savedCards.companyId, user.companyId),
          eq(savedCards.customerId, customerId),
          isNull(savedCards.removedAt),
        ),
      );
    if (cards.length === 0) throw notFound("There is no saved card.");
    for (const card of cards) await retire(context, tx, card, user.id);
  });
}

/* ---------- Charging it ---------- */

/** Puts a charge of the whole balance in line. The invoice is issued with it. */
export async function startCharge(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    card: SavedCard;
    author: Author;
  },
): Promise<string> {
  const { company, card, author } = input;
  const invoice = await issue(context, tx, input.invoice, company);
  const paid = (await paidOf(tx, [invoice.id])).get(invoice.id);
  const amountCents = invoice.totalCents - (paid?.paidCents ?? 0);
  const now = context.now();
  const [row] = await tx
    .insert(onlinePayments)
    .values({
      companyId: company.id,
      invoiceId: invoice.id,
      kind: "saved_card",
      status: "processing",
      live: card.live,
      amountCents,
      method: "card",
      label: card.label,
      nextCheckAt: new Date(now.getTime() + 10 * MINUTE),
      createdAt: now,
    })
    .returning({ id: onlinePayments.id });
  if (!row) throw new Error("The charge was not saved.");
  await noteOnJobs(context, tx, invoice, {
    kind: "status",
    author,
    text: `Charging the saved card for invoice ${invoiceLabel(invoice.number)}: ${moneyLabel(amountCents)}, ${card.label}.`,
  });
  // A pay page that is still open would take the money a second time.
  await context.queue.send(tx, "close-pay-pages", { invoiceId: invoice.id });
  return row.id;
}

/**
 * Charges a card that waits for it. Stripe is asked with the same number each
 * time, so a try after a lost answer does not charge again. Null: somebody
 * else has finished it.
 */
export async function chargeWaitingCard(
  context: AppContext,
  stripe: StripeGateway,
  row: OnlinePayment,
): Promise<PaymentFacts | null> {
  const ready = await context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, row.companyId, row.invoiceId);
    const [current] = await tx
      .select({ status: onlinePayments.status })
      .from(onlinePayments)
      .where(eq(onlinePayments.id, row.id));
    const paid = (await paidOf(tx, [invoice.id])).get(invoice.id);
    return {
      waits: current?.status === "processing",
      number: invoice.number,
      owed:
        invoice.status === "void"
          ? 0
          : Math.max(0, invoice.totalCents - (paid?.paidCents ?? 0)),
      card: await savedCardOf(tx, invoice.customerId, row.live),
    };
  });
  if (!ready.waits) return null;
  const without = (
    status: "expired" | "failed",
    reason: string,
  ): PaymentFacts => ({
    status,
    intentId: null,
    amountCents: row.amountCents,
    method: "card",
    label: row.label,
    reason,
    card: null,
  });
  if (ready.owed === 0) {
    return without("expired", "The invoice was paid another way first.");
  }
  if (ready.owed !== row.amountCents) {
    return without("failed", "The balance changed before it was charged.");
  }
  const { card } = ready;
  if (!card) {
    return without("failed", "The card was removed before it was charged.");
  }
  if (context.now().getTime() - row.createdAt.getTime() > GIVE_UP_AFTER) {
    return without("failed", "Stripe did not answer for a day.");
  }
  try {
    return await stripe.chargeCard({
      rowId: row.id,
      invoiceId: row.invoiceId,
      amountCents: row.amountCents,
      title: `Invoice ${invoiceLabel(ready.number)}`,
      stripeCustomerId: card.stripeCustomerId,
      stripeCardId: card.stripeCardId,
    });
  } catch (error) {
    if (!(error instanceof StripeProblem) || error.kind === "unreachable") {
      throw error;
    }
    if (error.kind === "unknown_record") {
      // Taken away on Stripe's site, or another account is connected now.
      await context.db.transaction((tx) => retire(context, tx, card, null));
      return without("failed", "Stripe does not know this card anymore.");
    }
    return without("failed", error.message);
  }
}

/** A visit is done: the saved card pays its invoice, when there is one. */
chargeSteps.push(async (context, tx, { company, invoice, author }) => {
  const { stripe } = context;
  if (!stripe || !company.chargeSavedCards) return false;
  if (invoice.totalCents < LEAST_ONLINE_CENTS) return false;
  const card = await savedCardOf(tx, invoice.customerId, stripe.live);
  if (!card) return false;
  if (!coversVisits(context, card, await jobsOfInvoice(tx, invoice))) {
    return false;
  }
  const id = await startCharge(context, tx, {
    company,
    invoice,
    card,
    author: "id" in author ? author : SYSTEM,
  });
  await context.queue.send(tx, "charge-saved-card", { onlinePaymentId: id });
  return true;
});
