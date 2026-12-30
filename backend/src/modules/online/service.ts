import { and, asc, desc, eq, inArray, lte, ne } from "drizzle-orm";
import { z } from "zod";
import type { AppContext } from "../../context.ts";
import type { Transaction } from "../../db/client.ts";
import { onlinePayments } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { dateLabel, localDate } from "../../lib/dates.ts";
import { ApiError, conflict, notFound } from "../../lib/errors.ts";
import { moneyLabel } from "../../lib/money.ts";
import { loadCompany, todayOf, type Company } from "../company/company.ts";
import { requireCustomer } from "../customers/service.ts";
import { SYSTEM, type Author } from "../jobs/diary.ts";
import { invoiceLabel, LEAST_ONLINE_CENTS } from "../invoices/rules.ts";
import {
  canPayOnline,
  issue,
  jobsOfInvoice,
  lockInvoice,
  noteOnJobs,
  sendAfterPartPayment,
  sendNow,
  takePayment,
  whatOf,
  type Invoice,
} from "../invoices/service.ts";
import { paidOf, summarize } from "../invoices/summary.ts";
import {
  chargeWaitingCard,
  keepCard,
  saveCardWords,
  startCharge,
  stripeCustomerFor,
} from "./cards.ts";
import { followRefunds, writeDispute } from "./money-back.ts";
import { raiseProblem } from "./problems.ts";
import {
  StripeProblem,
  type PaymentFacts,
  type StripeGateway,
  type StripeNews,
} from "./stripe.ts";
import { coversVisits, savedCardOf, type OnlinePayment } from "./summary.ts";

/*
 * Paying an invoice online. The customer pays on Stripe's own page, so a card
 * number never reaches us. Stripe is always asked how a payment stands: what
 * a browser or a message says only starts the question. The question is asked
 * from three places, so one that fails does not matter: Stripe's message, the
 * page the customer comes back to, and a check every 10 minutes.
 */

const CUSTOMER: Author = { name: "Customer, online" };
const MINUTE = 60_000;
/**
 * Most customers take another card right away. Only who has not paid by then
 * gets an email about a declined one.
 */
const DECLINE_WAIT_SECONDS = 3 * 60;

/** The pay page can be down while everything else works. */
const notNow = () =>
  new ApiError(
    503,
    "online_payment_down",
    "Online payment does not work right now. Try again in a few minutes, or call us.",
  );

/**
 * When to ask Stripe again: after 10 minutes, then with pauses that grow with
 * the age of the payment, up to 6 hours. A test account answers only so many
 * questions.
 */
export function nextCheckAt(
  now: Date,
  payment: Pick<OnlinePayment, "createdAt" | "expiresAt" | "status">,
): Date {
  const age = now.getTime() - payment.createdAt.getTime();
  const pause = Math.min(Math.max(age, 10 * MINUTE), 6 * 60 * MINUTE);
  const next = now.getTime() + pause;
  const closes = payment.expiresAt?.getTime();
  // An open page is looked at once more right after it closed.
  return new Date(
    payment.status === "open" && closes && closes > now.getTime()
      ? Math.min(next, closes + 2 * MINUTE)
      : next,
  );
}

/* ---------- The customer starts to pay ---------- */

/** Opens Stripe's page for the balance of an invoice, or the one that is open. */
export async function startPayment(
  context: AppContext,
  input: {
    company: Company;
    invoiceId: string;
    /** The secret of the link the customer came with, to bring them back. */
    token: string;
    saveCard: boolean;
  },
): Promise<{ url: string }> {
  const { company, saveCard } = input;
  const { stripe } = context;
  if (!stripe) throw notFound("Online payment is not available.");
  const now = context.now();

  const start = await context.db.transaction(async (tx) => {
    const invoice = await lockInvoice(tx, company.id, input.invoiceId);
    const summary = summarize(
      invoice,
      (await paidOf(tx, [invoice.id])).get(invoice.id),
      todayOf(context, company),
    );
    if (summary.state === "void") {
      throw conflict(
        "This invoice was cancelled. You owe nothing on it.",
        undefined,
        "invoice_void",
      );
    }
    if (summary.onItsWay) {
      throw conflict(
        "Your payment is on its way. You do not need to pay again.",
        undefined,
        "on_its_way",
      );
    }
    if (summary.balanceCents === 0) {
      throw conflict(
        "This invoice is paid already. Thank you.",
        undefined,
        "already_paid",
      );
    }
    if (!canPayOnline(context, summary.balanceCents)) {
      throw conflict(
        `Online payment starts at ${moneyLabel(LEAST_ONLINE_CENTS)}. Call us to pay this invoice.`,
        undefined,
        "too_small",
      );
    }
    const open = await tx
      .select()
      .from(onlinePayments)
      .where(
        and(
          eq(onlinePayments.invoiceId, invoice.id),
          eq(onlinePayments.status, "open"),
          eq(onlinePayments.live, stripe.live),
        ),
      )
      .orderBy(desc(onlinePayments.createdAt));
    const same = open.find(
      (row) =>
        row.url !== null &&
        row.amountCents === summary.balanceCents &&
        (row.saveCardText !== null) === saveCard &&
        row.expiresAt !== null &&
        row.expiresAt.getTime() > now.getTime() + 10 * MINUTE,
    );
    if (same?.url) return { url: same.url };
    const [row] = await tx
      .insert(onlinePayments)
      .values({
        companyId: company.id,
        invoiceId: invoice.id,
        kind: "checkout",
        status: "open",
        live: stripe.live,
        amountCents: summary.balanceCents,
        saveCardText: saveCard ? saveCardWords(company) : null,
        nextCheckAt: new Date(now.getTime() + 10 * MINUTE),
        createdAt: now,
      })
      .returning();
    if (!row) throw new Error("The payment was not saved.");
    return {
      url: null,
      row,
      invoice,
      customer: await requireCustomer(tx, company.id, invoice.customerId),
      what: whatOf(await jobsOfInvoice(tx, invoice), company.timeZone),
      others: open.length > 0,
    };
  });
  if (start.url !== null) return { url: start.url };

  const { row, invoice, customer } = start;
  const link = `${context.config.userUrl}/pay/${input.token}`;
  const makePage = (stripeCustomerId: string | null) =>
    stripe.createPage({
      rowId: row.id,
      invoiceId: invoice.id,
      amountCents: row.amountCents,
      title: `Invoice ${invoiceLabel(invoice.number)}`,
      details: start.what,
      email: customer.documentsEmail,
      save:
        stripeCustomerId && row.saveCardText
          ? { stripeCustomerId, words: row.saveCardText }
          : null,
      paidUrl: `${link}/paid`,
      backUrl: link,
    });
  try {
    const page = saveCard
      ? await stripeCustomerFor(context, stripe, customer, makePage)
      : await makePage(null);
    await context.db
      .update(onlinePayments)
      .set({
        sessionId: page.sessionId,
        url: page.url,
        expiresAt: page.expiresAt,
      })
      .where(eq(onlinePayments.id, row.id));
    if (start.others) {
      await context.queue.send(context.db, "close-pay-pages", {
        invoiceId: invoice.id,
      });
    }
    return { url: page.url };
  } catch (error) {
    if (!(error instanceof StripeProblem)) throw error;
    // Nobody got to see the page, so nobody can pay on it.
    await context.db
      .update(onlinePayments)
      .set({ status: "expired", reason: error.message, nextCheckAt: null })
      .where(eq(onlinePayments.id, row.id));
    throw notNow();
  }
}

/**
 * Closes the open pay pages that ask for something else than what is owed
 * now. The newest page with the right amount stays.
 */
export async function closePayPages(
  context: AppContext,
  invoiceId: string,
): Promise<void> {
  const { stripe } = context;
  if (!stripe) return;
  const open = await context.db
    .select()
    .from(onlinePayments)
    .where(
      and(
        eq(onlinePayments.invoiceId, invoiceId),
        eq(onlinePayments.status, "open"),
        eq(onlinePayments.live, stripe.live),
      ),
    )
    .orderBy(desc(onlinePayments.createdAt));
  const [first] = open;
  if (!first) return;
  const company = await loadCompany(context.db, first.companyId);
  const invoice = await readInvoiceRow(context, first);
  const summary = summarize(
    invoice,
    (await paidOf(context.db, [invoiceId])).get(invoiceId),
    todayOf(context, company),
  );
  const wanted =
    summary.state === "void" || summary.onItsWay ? 0 : summary.balanceCents;
  let kept = false;
  for (const row of open) {
    if (!row.sessionId) continue;
    if (!kept && row.amountCents === wanted) {
      kept = true;
      continue;
    }
    if (await stripe.closePage(row.sessionId)) {
      await context.db
        .update(onlinePayments)
        .set({ status: "expired", nextCheckAt: null })
        .where(
          and(eq(onlinePayments.id, row.id), eq(onlinePayments.status, "open")),
        );
    } else {
      // Too late: somebody paid on it, or it closed by itself.
      await settlePayment(context, row.id);
    }
  }
}

async function readInvoiceRow(
  context: AppContext,
  row: OnlinePayment,
): Promise<Invoice> {
  const invoice = await context.db.query.invoices.findFirst({
    where: (table, { eq: is }) => is(table.id, row.invoiceId),
  });
  if (!invoice) throw new Error("The invoice of an online payment is missing.");
  return invoice;
}

/* ---------- What became of it ---------- */

/**
 * Asks Stripe how one payment stands and writes it down. Runs as often as it
 * likes: a payment is recorded once. Throws StripeProblem when Stripe does
 * not answer.
 */
export async function settlePayment(
  context: AppContext,
  id: string,
): Promise<void> {
  const { stripe } = context;
  const [row] = await context.db
    .select()
    .from(onlinePayments)
    .where(eq(onlinePayments.id, id));
  if (!stripe || !row || row.live !== stripe.live || row.status === "paid") {
    return;
  }
  const facts = await askStripe(context, stripe, row);
  if (!facts) return;
  await context.db.transaction((tx) => writeDown(context, tx, row, facts));
}

async function askStripe(
  context: AppContext,
  stripe: StripeGateway,
  row: OnlinePayment,
): Promise<PaymentFacts | null> {
  const gone = (reason: string): PaymentFacts => ({
    status: "expired",
    intentId: row.intentId,
    amountCents: row.amountCents,
    method: null,
    label: null,
    reason,
    card: null,
  });
  try {
    if (row.kind === "saved_card") {
      return row.intentId
        ? (await stripe.readPayment(row.intentId)).facts
        : await chargeWaitingCard(context, stripe, row);
    }
    return row.sessionId
      ? await stripe.readPage(row.sessionId)
      : gone("The pay page was never made.");
  } catch (error) {
    if (error instanceof StripeProblem && error.kind === "unknown_record") {
      // Another account is connected now: this payment ended with the old one.
      return gone("The connected Stripe account does not know this payment.");
    }
    throw error;
  }
}

/** Writes down what Stripe said. The invoice is locked first, then the row. */
async function writeDown(
  context: AppContext,
  tx: Transaction,
  { id, companyId, invoiceId }: OnlinePayment,
  facts: PaymentFacts,
): Promise<void> {
  const company = await loadCompany(tx, companyId);
  const invoice = await lockInvoice(tx, companyId, invoiceId);
  const [row] = await tx
    .select()
    .from(onlinePayments)
    .where(eq(onlinePayments.id, id))
    .for("update");
  if (!row || row.status === "paid") return;
  const change = (values: Partial<typeof onlinePayments.$inferInsert>) =>
    tx
      .update(onlinePayments)
      .set({
        method: facts.method ?? row.method,
        label: facts.label ?? row.label,
        intentId: facts.intentId ?? row.intentId,
        ...values,
      })
      .where(eq(onlinePayments.id, id));
  const label = invoiceLabel(invoice.number);
  const from = facts.label ?? row.label ?? "a bank account";

  switch (facts.status) {
    case "open": {
      await change({
        reason: facts.reason ?? row.reason,
        nextCheckAt: nextCheckAt(context.now(), row),
      });
      // The first declined try on this page. More of them make no more emails.
      if (!facts.reason || row.reason) return;
      await noteOnJobs(context, tx, invoice, {
        kind: "status",
        author: CUSTOMER,
        text: `Online payment of ${moneyLabel(row.amountCents)} for invoice ${label} was declined${facts.label ? `, ${facts.label}` : ""}: ${facts.reason}`,
      });
      await context.queue.send(
        tx,
        "payment-declined",
        { onlinePaymentId: id },
        { afterSeconds: DECLINE_WAIT_SECONDS },
      );
      return;
    }

    case "expired":
      if (row.status === "expired") return;
      await change({
        status: "expired",
        reason: facts.reason,
        nextCheckAt: null,
      });
      return;

    case "processing": {
      await change({
        status: "processing",
        nextCheckAt: nextCheckAt(context.now(), row),
      });
      if (row.status === "processing") return;
      // The customer has done their part: the invoice is theirs now.
      const issued =
        invoice.status === "draft"
          ? await issue(context, tx, invoice, company)
          : invoice;
      await noteOnJobs(context, tx, issued, {
        kind: "status",
        author: CUSTOMER,
        text: `Bank payment of ${moneyLabel(row.amountCents)} for invoice ${label} started, ${from}. It can take up to 4 business days.`,
      });
      return;
    }

    case "failed": {
      if (row.status === "failed") return;
      await change({
        status: "failed",
        reason: facts.reason,
        nextCheckAt: null,
      });
      await paymentFailed(context, tx, { company, invoice, row, facts });
      return;
    }

    case "paid":
      await change({
        status: "paid",
        amountCents: facts.amountCents,
        reason: null,
        nextCheckAt: null,
      });
      await record(context, tx, { company, invoice, row, facts });
  }
}

/** The customer thought it was paid: they hear that it is not, with the link. */
async function paymentFailed(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    row: OnlinePayment;
    facts: PaymentFacts;
  },
): Promise<void> {
  const { company, invoice, row, facts } = input;
  const from = facts.label ?? row.label;
  const card = row.kind === "saved_card";
  await noteOnJobs(context, tx, invoice, {
    kind: "status",
    author: card ? SYSTEM : CUSTOMER,
    text: `${card ? "The saved card was not charged" : "The bank payment did not go through"}${from ? `, ${from}` : ""}: ${facts.reason ?? "no reason given"}`,
  });
  const paid = (await paidOf(tx, [invoice.id])).get(invoice.id);
  const owed = invoice.totalCents - (paid?.paidCents ?? 0);
  if (invoice.status === "void" || owed <= 0) return;
  await sendNow(context, tx, {
    company,
    invoice,
    author: SYSTEM,
    failed: card
      ? `We could not charge your saved card${from ? `, ${from}` : ""}.`
      : `Your bank payment of ${moneyLabel(row.amountCents)} did not go through.`,
  });
}

/**
 * Some minutes after a card, Apple Pay or the like was declined on Stripe's
 * page. A customer who has not paid another way gets an email with the link.
 */
export async function tellOfDecline(
  context: AppContext,
  id: string,
): Promise<void> {
  // They may have paid a moment ago.
  await settlePayment(context, id);
  const [row] = await context.db
    .select()
    .from(onlinePayments)
    .where(eq(onlinePayments.id, id));
  if (!row || (row.status !== "open" && row.status !== "expired")) return;
  await context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, row.companyId);
    const invoice = await lockInvoice(tx, row.companyId, row.invoiceId);
    // Still on site with the technician: the invoice goes out after that.
    if (invoice.status === "draft") return;
    const summary = summarize(
      invoice,
      (await paidOf(tx, [invoice.id])).get(invoice.id),
      todayOf(context, company),
    );
    if (
      summary.state === "void" ||
      summary.onItsWay ||
      summary.balanceCents === 0
    ) {
      return;
    }
    await sendNow(context, tx, {
      company,
      invoice,
      author: SYSTEM,
      failed: `Your payment of ${moneyLabel(row.amountCents)}${row.label ? ` with ${row.label}` : ""} did not go through.`,
    });
  });
}

/**
 * The money is there: it goes on the invoice like any other payment. What
 * does not fit, because the invoice was paid another way or voided in the
 * meantime, is kept for the office to decide.
 */
async function record(
  context: AppContext,
  tx: Transaction,
  input: {
    company: Company;
    invoice: Invoice;
    row: OnlinePayment;
    facts: PaymentFacts;
  },
): Promise<void> {
  const { company, invoice, row, facts } = input;
  const label = invoiceLabel(invoice.number);
  const author = row.kind === "saved_card" ? SYSTEM : CUSTOMER;
  const paid = (await paidOf(tx, [invoice.id])).get(invoice.id);
  const owed =
    invoice.status === "void"
      ? 0
      : Math.max(0, invoice.totalCents - (paid?.paidCents ?? 0));
  const fits = Math.min(owed, facts.amountCents);
  if (fits > 0) {
    const taken = await takePayment(context, tx, {
      company,
      invoice,
      author,
      channel: "online",
      payment: {
        amountCents: fits,
        method: facts.method ?? "card",
        reference: facts.label,
        note: null,
        provider: "stripe",
        providerReference: facts.intentId ?? undefined,
      },
    });
    await tx
      .update(onlinePayments)
      .set({ paymentId: taken.paymentId })
      .where(eq(onlinePayments.id, row.id));
    if (taken.balanceCents > 0 && invoice.status === "draft") {
      // The price changed while the customer paid on site.
      await sendAfterPartPayment(context, tx, {
        company,
        invoice: taken.invoice,
        author,
      });
    }
  }
  const over = facts.amountCents - fits;
  if (over > 0) {
    await raiseProblem(context, tx, {
      company,
      invoice,
      rowId: row.id,
      problem: `${moneyLabel(over)} came in too much, because the invoice ${invoice.status === "void" ? "was voided" : "was paid already"}. Give it back with the Refund button.`,
    });
  }
  if (facts.card && row.saveCardText) {
    await keepCard(context, tx, {
      company,
      invoice,
      row,
      card: { ...facts.card, label: facts.label ?? "Card" },
    });
  }
  context.logger.info(
    { invoice: label, live: row.live, kind: row.kind },
    "online payment recorded",
  );
}

/* ---------- The three places that ask ---------- */

/**
 * The customer is back from Stripe's page: every payment of this invoice that
 * is not finished is looked at. False when Stripe did not answer: the timed
 * check finds it later.
 */
export async function checkInvoicePayments(
  context: AppContext,
  invoiceId: string,
): Promise<boolean> {
  const rows = await context.db
    .select({ id: onlinePayments.id })
    .from(onlinePayments)
    .where(
      and(
        eq(onlinePayments.invoiceId, invoiceId),
        inArray(onlinePayments.status, ["open", "processing"]),
      ),
    )
    .orderBy(desc(onlinePayments.createdAt))
    .limit(5);
  let answered = true;
  for (const { id } of rows) {
    try {
      await settlePayment(context, id);
    } catch (error) {
      if (!(error instanceof StripeProblem)) throw error;
      answered = false;
    }
  }
  return answered;
}

/** Every 10 minutes: the payments whose time to be looked at has come. */
export async function checkOnlinePayments(
  context: AppContext,
): Promise<number> {
  const { stripe, db } = context;
  if (!stripe) return 0;
  const now = context.now();
  // Test payments end when the real account is connected, and the other way.
  await db
    .update(onlinePayments)
    .set({
      status: "expired",
      nextCheckAt: null,
      reason: "Another kind of Stripe account is connected now.",
    })
    .where(
      and(
        ne(onlinePayments.live, stripe.live),
        inArray(onlinePayments.status, ["open", "processing"]),
      ),
    );
  const due = await db
    .select()
    .from(onlinePayments)
    .where(
      and(
        lte(onlinePayments.nextCheckAt, now),
        eq(onlinePayments.live, stripe.live),
      ),
    )
    .orderBy(asc(onlinePayments.nextCheckAt))
    .limit(50);
  for (const row of due) {
    // First: whatever goes wrong below, it is not asked again at once.
    await db
      .update(onlinePayments)
      .set({ nextCheckAt: nextCheckAt(now, row) })
      .where(eq(onlinePayments.id, row.id));
    try {
      if (row.status === "paid") await followRefunds(context, row.id);
      else await settlePayment(context, row.id);
    } catch (error) {
      if (!(error instanceof StripeProblem)) throw error;
      if (error.kind === "unreachable") break;
    }
  }
  return due.length;
}

const uuid = z.uuid();

/** The payment of ours a message from Stripe is about, if it is one of ours. */
async function rowOf(
  context: AppContext,
  news: StripeNews,
): Promise<OnlinePayment | null> {
  const { db, stripe } = context;
  const find = async (
    column:
      | typeof onlinePayments.id
      | typeof onlinePayments.sessionId
      | typeof onlinePayments.intentId,
    value: string | null,
  ) => {
    if (!value) return null;
    const [row] = await db
      .select()
      .from(onlinePayments)
      .where(eq(column, value));
    return row ?? null;
  };
  const byId = async (id: string | null) =>
    uuid.safeParse(id).success ? find(onlinePayments.id, id) : null;
  if (news.kind !== "dispute") {
    const row =
      (await byId(news.rowId)) ??
      (await find(onlinePayments.sessionId, news.sessionId));
    if (row) return row;
  }
  const known = await find(onlinePayments.intentId, news.intentId);
  if (known || !news.intentId || !stripe) return known;
  // Its number is not written down here yet, but Stripe knows whose it is.
  try {
    return await byId((await stripe.readPayment(news.intentId)).rowId);
  } catch (error) {
    if (error instanceof StripeProblem && error.kind === "unknown_record") {
      return null;
    }
    throw error;
  }
}

/** Handles one message from Stripe. Throws to be tried again. */
export async function handleNews(
  context: AppContext,
  news: StripeNews,
): Promise<void> {
  const row = await rowOf(context, news);
  // The company may take other payments with the same account.
  if (!row || row.live !== context.stripe?.live) return;
  if (row.status !== "paid") {
    if (news.kind === "payment") {
      // Stripe's answer with these numbers may have got lost on its way here.
      await context.db
        .update(onlinePayments)
        .set({
          sessionId: row.sessionId ?? news.sessionId,
          intentId: row.intentId ?? news.intentId,
        })
        .where(eq(onlinePayments.id, row.id));
    }
    await settlePayment(context, row.id);
  }
  if (news.kind === "refund") await followRefunds(context, row.id);
  if (news.kind === "dispute") await writeDispute(context, row.id, news);
}

/* ---------- The office ---------- */

/** "Charge saved card" on the invoice: the answer comes at once. */
export async function chargeNow(
  context: AppContext,
  user: CurrentUser,
  invoiceId: string,
): Promise<void> {
  const { stripe } = context;
  if (!stripe) throw notFound("Online payment is not available.");
  const id = await context.db.transaction(async (tx) => {
    const company = await loadCompany(tx, user.companyId);
    const invoice = await lockInvoice(tx, company.id, invoiceId);
    const summary = summarize(
      invoice,
      (await paidOf(tx, [invoice.id])).get(invoice.id),
      todayOf(context, company),
    );
    if (summary.onItsWay) {
      throw conflict(
        "A payment for this invoice is on its way.",
        undefined,
        "on_its_way",
      );
    }
    if (
      summary.state === "void" ||
      !canPayOnline(context, summary.balanceCents)
    ) {
      throw conflict(
        "There is nothing to charge on this invoice.",
        undefined,
        "nothing_due",
      );
    }
    const card = await savedCardOf(tx, invoice.customerId, stripe.live);
    if (!card) {
      throw conflict(
        "This customer has no saved card.",
        undefined,
        "no_saved_card",
      );
    }
    if (!coversVisits(context, card, await jobsOfInvoice(tx, invoice))) {
      throw conflict(
        `The customer agreed on ${dateLabel(localDate(card.agreedAt, company.timeZone))} to be charged for later visits. This invoice has an earlier one: send it instead.`,
        undefined,
        "not_agreed",
      );
    }
    return startCharge(context, tx, { company, invoice, card, author: user });
  });
  try {
    await settlePayment(context, id);
  } catch (error) {
    // No answer: the timed check asks again, with the same number.
    if (!(error instanceof StripeProblem)) throw error;
  }
}

/** The office has looked at it: it leaves the dashboard. */
export async function closeProblem(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<void> {
  const [row] = await context.db
    .update(onlinePayments)
    .set({ problem: null })
    .where(
      and(
        eq(onlinePayments.companyId, user.companyId),
        eq(onlinePayments.id, id),
      ),
    )
    .returning({ id: onlinePayments.id });
  if (!row) throw notFound("This online payment does not exist.");
}
