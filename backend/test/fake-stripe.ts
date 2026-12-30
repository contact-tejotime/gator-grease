import { randomUUID } from "node:crypto";
import {
  StripeProblem,
  type OnlineMethod,
  type PageInput,
  type PaymentFacts,
  type RefundFacts,
  type StripeGateway,
} from "../src/modules/online/stripe.ts";

/*
 * Stands in for Stripe in the tests. Pages, payments and cards live in memory,
 * and the test says what the customer and the bank do.
 */

type Page = PageInput & {
  sessionId: string;
  status: "open" | "expired" | "complete";
  intentId: string | null;
  /** The last try, when it was declined. The page stays open. */
  declined: Pick<
    PaymentFacts,
    "intentId" | "method" | "label" | "reason"
  > | null;
};
type Payment = { rowId: string | null; facts: PaymentFacts };

const number = (prefix: string) =>
  `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 20)}`;

export function createFakeStripe(
  options: {
    live?: boolean;
    now?: () => Date;
    /** Where its pay pages are, for a browser. */
    site?: string;
  } = {},
) {
  const now = options.now ?? (() => new Date());
  const pages = new Map<string, Page>();
  const payments = new Map<string, Payment>();
  const refunds: (RefundFacts & { intentId: string })[] = [];
  const customers = new Set<string>();
  const cards = new Set<string>();
  /** Every call that changes something at Stripe, in order. */
  const calls: string[] = [];
  const state = {
    /** Stripe does not answer. */
    down: false,
    keyRefused: false,
    /** Said to every charge of a saved card. */
    declines: null as string | null,
    /** Said to every refund. */
    refusesRefunds: null as string | null,
    /** The answer to the next charge or refund gets lost on its way back. */
    losesAnswer: false,
    /** New refunds take a while, as they do at a bank. */
    slowRefunds: false,
  };

  function answer() {
    if (state.down) throw new StripeProblem("unreachable", "No answer.");
  }
  function lose() {
    if (!state.losesAnswer) return;
    state.losesAnswer = false;
    throw new StripeProblem("unreachable", "No answer.");
  }
  function pageOf(sessionId: string): Page {
    const page = pages.get(sessionId);
    if (!page) throw new StripeProblem("unknown_record", "No such page.");
    return page;
  }
  function paymentOf(intentId: string): Payment {
    const payment = payments.get(intentId);
    if (!payment) throw new StripeProblem("unknown_record", "No such payment.");
    return payment;
  }
  const empty = { method: null, label: null, reason: null, card: null };

  /** The customer fills in Stripe's page. */
  function pay(
    sessionId: string,
    method: OnlineMethod,
    status: "paid" | "processing",
    label: string,
  ): string {
    const page = pageOf(sessionId);
    if (page.status !== "open") throw new Error("This page is closed.");
    const intentId = page.declined?.intentId ?? number("pi");
    const card = page.save ? number("pm") : null;
    if (card) cards.add(card);
    payments.set(intentId, {
      rowId: page.rowId,
      facts: {
        status,
        intentId,
        amountCents: page.amountCents,
        method,
        label,
        reason: null,
        card:
          card && page.save
            ? {
                stripeCustomerId: page.save.stripeCustomerId,
                stripeCardId: card,
                expiryMonth: 12,
                expiryYear: 2030,
              }
            : null,
      },
    });
    pages.set(sessionId, { ...page, status: "complete", intentId });
    return intentId;
  }

  const gateway: StripeGateway = {
    live: options.live ?? false,
    keyRefused: () => state.keyRefused,
    checkKey: () => Promise.resolve(),

    createPage(input) {
      return Promise.resolve().then(() => {
        answer();
        if (input.save && !customers.has(input.save.stripeCustomerId)) {
          throw new StripeProblem("unknown_record", "No such customer.");
        }
        let page = [...pages.values()].find((row) => row.rowId === input.rowId);
        if (!page) {
          page = {
            ...input,
            sessionId: number("cs_test"),
            status: "open",
            intentId: null,
            declined: null,
          };
          pages.set(page.sessionId, page);
          calls.push("page");
        }
        return {
          sessionId: page.sessionId,
          url: `${options.site ?? "https://stripe.test"}/${page.sessionId}`,
          expiresAt: new Date(now().getTime() + 24 * 60 * 60_000),
        };
      });
    },

    closePage(sessionId) {
      return Promise.resolve().then(() => {
        answer();
        const page = pageOf(sessionId);
        if (page.status !== "open") return false;
        pages.set(sessionId, { ...page, status: "expired" });
        calls.push("close");
        return true;
      });
    },

    readPage(sessionId) {
      return Promise.resolve().then(() => {
        answer();
        const { status, intentId, amountCents, declined } = pageOf(sessionId);
        return intentId
          ? paymentOf(intentId).facts
          : {
              ...empty,
              status: status === "expired" ? "expired" : "open",
              intentId: null,
              amountCents,
              ...(status === "open" && declined),
            };
      });
    },

    readPayment(intentId) {
      return Promise.resolve().then(() => {
        answer();
        return paymentOf(intentId);
      });
    },

    chargeCard(input) {
      return Promise.resolve().then(() => {
        answer();
        if (!cards.has(input.stripeCardId)) {
          throw new StripeProblem("unknown_record", "No such card.");
        }
        // The same row again gets the same answer again.
        const known = [...payments.values()].find(
          (payment) => payment.rowId === input.rowId,
        );
        if (known) return known.facts;
        const intentId = number("pi");
        const facts: PaymentFacts = {
          status: state.declines ? "failed" : "paid",
          intentId,
          amountCents: input.amountCents,
          method: "card",
          label: "Visa ending 4242",
          reason: state.declines,
          card: null,
        };
        payments.set(intentId, { rowId: input.rowId, facts });
        calls.push(`charge ${input.amountCents}`);
        lose();
        return facts;
      });
    },

    refund(input) {
      return Promise.resolve().then(() => {
        answer();
        if (state.refusesRefunds) {
          throw new StripeProblem("refused", state.refusesRefunds);
        }
        const known = refunds.find((refund) => refund.rowId === input.rowId);
        if (known) return known;
        const refund = {
          refundId: number("re"),
          rowId: input.rowId,
          intentId: input.intentId,
          amountCents: input.amountCents,
          status: state.slowRefunds ? ("pending" as const) : ("done" as const),
        };
        refunds.push(refund);
        calls.push(`refund ${input.amountCents}`);
        lose();
        return refund;
      });
    },

    readRefunds(intentId) {
      return Promise.resolve().then(() => {
        answer();
        return refunds
          .filter((refund) => refund.intentId === intentId)
          .map(({ refundId, rowId, amountCents, status }) => ({
            refundId,
            rowId,
            amountCents,
            status,
          }));
      });
    },

    createCustomer() {
      return Promise.resolve().then(() => {
        answer();
        const id = number("cus");
        customers.add(id);
        calls.push("customer");
        return id;
      });
    },

    removeCard(stripeCardId) {
      return Promise.resolve().then(() => {
        answer();
        cards.delete(stripeCardId);
        calls.push("forget card");
      });
    },

    readNews() {
      throw new Error("Tests of the messages use the real check.");
    },
  };

  return {
    gateway,
    state,
    calls,
    pages,
    cards,
    /** The page of this address, as startPayment answered it. */
    pageAt: (url: string) => pageOf(url.split("/").at(-1) ?? ""),
    payByCard: (url: string, label = "Visa ending 4242") =>
      pay(url.split("/").at(-1) ?? "", "card", "paid", label),
    /** The card is declined. The customer can try again on the same page. */
    decline(url: string, reason: string, label = "Visa ending 0002") {
      const page = pageOf(url.split("/").at(-1) ?? "");
      pages.set(page.sessionId, {
        ...page,
        declined: {
          intentId: page.declined?.intentId ?? number("pi"),
          method: "card",
          label,
          reason,
        },
      });
    },
    payByBank: (url: string) =>
      pay(
        url.split("/").at(-1) ?? "",
        "bank_transfer",
        "processing",
        "Chase ending 6789",
      ),
    /** Days later: the bank has paid, or not. */
    bankSays(intentId: string, reason: string | null) {
      const payment = paymentOf(intentId);
      payments.set(intentId, {
        ...payment,
        facts: {
          ...payment.facts,
          status: reason ? "failed" : "paid",
          reason,
        },
      });
    },
    /** Somebody gives money back on Stripe's own site. */
    refundThere(intentId: string, amountCents: number): string {
      const refundId = number("re");
      refunds.push({
        refundId,
        rowId: null,
        intentId,
        amountCents,
        status: "done",
      });
      return refundId;
    },
    refundBecomes(status: RefundFacts["status"]) {
      for (const refund of refunds) refund.status = status;
    },
    /** Another Stripe account is connected: it knows nothing of the old one. */
    forgetEverything() {
      pages.clear();
      payments.clear();
      customers.clear();
      cards.clear();
    },
  };
}

export type FakeStripe = ReturnType<typeof createFakeStripe>;
