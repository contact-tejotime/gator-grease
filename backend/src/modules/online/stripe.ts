import Stripe from "stripe";
import type { Config } from "../../config.ts";
import type { Logger } from "../../lib/logger.ts";

/*
 * The only file that talks to Stripe. Everything else works with the plain
 * facts below, so a test can stand in for Stripe.
 */

export type OnlineMethod = "card" | "bank_transfer";

/** A card the customer agreed to have charged again. */
export type CardFacts = {
  stripeCustomerId: string;
  stripeCardId: string;
  expiryMonth: number | null;
  expiryYear: number | null;
};

/** Where one payment stands at Stripe. */
export type PaymentFacts = {
  /**
   * open: nobody has paid yet. processing: the money is on its way, days for
   * a bank. The rest are the ends.
   */
  status: "open" | "processing" | "paid" | "failed" | "expired";
  /** Stripe's number of the payment. Null until the customer tries to pay. */
  intentId: string | null;
  amountCents: number;
  method: OnlineMethod | null;
  /** "Visa ending 4242" */
  label: string | null;
  /**
   * Why it failed, in Stripe's words for the customer. On an open page: why
   * the last try was declined. The customer can try again there.
   */
  reason: string | null;
  card: CardFacts | null;
};

export type RefundFacts = {
  refundId: string;
  /** The row of ours it belongs to. Null when it was made on Stripe's site. */
  rowId: string | null;
  amountCents: number;
  status: "pending" | "done" | "failed";
};

/** What a message from Stripe is about. It is kept as JSON until it is handled. */
export type StripeNews =
  | {
      kind: "payment" | "refund";
      rowId: string | null;
      sessionId: string | null;
      intentId: string | null;
    }
  | {
      kind: "dispute";
      intentId: string;
      amountCents: number;
      status: "open" | "won" | "lost";
      /** The last moment to answer it, as an ISO date. */
      answerBy: string | null;
    };

export type PageInput = {
  /** Our row. The same row never makes two pages. */
  rowId: string;
  invoiceId: string;
  amountCents: number;
  /** "Invoice INV-0130" */
  title: string;
  /** "Bayside Grill, service on 23 Dec 2026" */
  details: string;
  /** Filled in for the customer on Stripe's page. */
  email: string | null;
  /** Set when the customer agreed to save the card, with what they agreed to. */
  save: { stripeCustomerId: string; words: string } | null;
  paidUrl: string;
  backUrl: string;
};

/**
 * Stripe said no, or did not answer.
 *
 *   unreachable     no answer, or our key was refused: nobody knows, ask again
 *   unknown_record  the account of this key does not have it
 *   refused         Stripe understood, and will say the same next time
 */
export class StripeProblem extends Error {
  readonly kind: "unreachable" | "unknown_record" | "refused";

  constructor(kind: StripeProblem["kind"], message: string) {
    super(message);
    this.name = "StripeProblem";
    this.kind = kind;
  }
}

export type StripeGateway = {
  /** True when the key moves real money. */
  live: boolean;
  /** True while Stripe refuses our key. */
  keyRefused(): boolean;
  /** Asks Stripe whether the key works, and remembers the answer. */
  checkKey(): Promise<void>;
  /** Makes the page where the customer pays one invoice. */
  createPage(
    input: PageInput,
  ): Promise<{ sessionId: string; url: string; expiresAt: Date }>;
  /** Closes a page. False when it is closed already, or paid. */
  closePage(sessionId: string): Promise<boolean>;
  readPage(sessionId: string): Promise<PaymentFacts>;
  /** One payment by its own number, and the row of ours it belongs to. */
  readPayment(
    intentId: string,
  ): Promise<{ rowId: string | null; facts: PaymentFacts }>;
  /** Charges a saved card. The same row is never charged twice. */
  chargeCard(input: {
    rowId: string;
    invoiceId: string;
    amountCents: number;
    title: string;
    stripeCustomerId: string;
    stripeCardId: string;
  }): Promise<PaymentFacts>;
  /** Gives money back. The same row never gives it back twice. */
  refund(input: {
    rowId: string;
    intentId: string;
    amountCents: number;
  }): Promise<RefundFacts>;
  readRefunds(intentId: string): Promise<RefundFacts[]>;
  createCustomer(input: {
    customerId: string;
    name: string;
    email: string | null;
  }): Promise<string>;
  removeCard(stripeCardId: string): Promise<void>;
  /**
   * Reads a message from Stripe. Throws StripeProblem when its signature is
   * wrong. Null: a real message about something else.
   */
  readNews(body: Buffer, signature: string): StripeNews | null;
};

/** The messages Stripe must send us. The README lists the same ones. */
export const STRIPE_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "refund.created",
  "refund.updated",
  "refund.failed",
  "charge.dispute.created",
  "charge.dispute.closed",
] as const;

const BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
};

/** Stripe's sentence without its request number and its note about test accounts. */
const plain = (message: string) =>
  message
    .replace(/^\[req_\w+\]\s*/, "")
    .replace(/\s*\(This is an unclaimed Stripe sandbox.*\)$/s, "");

/** Why a payment failed. The office reads it, and the job diary keeps it. */
const reasonOf = (failure: { code?: string; message?: string } | null) =>
  // Stripe's own words for this one are meant for programmers.
  failure?.code === "authentication_required"
    ? "The bank wants the customer to confirm this payment."
    : plain(failure?.message ?? "The payment did not go through.");

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

const WALLETS: Record<string, string> = {
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  samsung_pay: "Samsung Pay",
};

/**
 * "Visa ending 4242", "Apple Pay, Visa ending 4242", "Chase ending 6789".
 * Never more of the number.
 */
function labelOf(method: Stripe.PaymentMethod | null): string | null {
  if (method?.card) {
    const { brand, last4, wallet } = method.card;
    const app = wallet ? WALLETS[wallet.type] : undefined;
    return `${app ? `${app}, ` : ""}${BRANDS[brand] ?? "Card"} ending ${last4}`;
  }
  if (method?.us_bank_account) {
    const { bank_name: bank, last4 } = method.us_bank_account;
    return `${bank ?? "Bank account"}${last4 ? ` ending ${last4}` : ""}`;
  }
  return null;
}

/** Reads a payment that came with its payment method. */
function factsOf(intent: Stripe.PaymentIntent): PaymentFacts {
  // A failed payment lets go of its method: the error still knows it.
  const failure = intent.last_payment_error;
  const method =
    typeof intent.payment_method === "object" && intent.payment_method
      ? intent.payment_method
      : (failure?.payment_method ?? null);
  const customerId = idOf(intent.customer);
  const status: PaymentFacts["status"] =
    intent.status === "succeeded"
      ? "paid"
      : intent.status === "processing"
        ? "processing"
        : "failed";
  return {
    status,
    intentId: intent.id,
    amountCents: status === "paid" ? intent.amount_received : intent.amount,
    method: method?.us_bank_account
      ? "bank_transfer"
      : method?.card
        ? "card"
        : null,
    label: labelOf(method),
    reason: status === "failed" ? reasonOf(failure) : null,
    card:
      status === "paid" &&
      method?.card &&
      customerId &&
      intent.setup_future_usage === "off_session"
        ? {
            stripeCustomerId: customerId,
            stripeCardId: method.id,
            expiryMonth: method.card.exp_month,
            expiryYear: method.card.exp_year,
          }
        : null,
  };
}

const refundFacts = (refund: Stripe.Refund): RefundFacts => ({
  refundId: refund.id,
  rowId: refund.metadata?.online_refund_id ?? null,
  amountCents: refund.amount,
  status:
    refund.status === "succeeded"
      ? "done"
      : refund.status === "failed" || refund.status === "canceled"
        ? "failed"
        : "pending",
});

const nothing = {
  intentId: null,
  method: null,
  label: null,
  reason: null,
  card: null,
};

function newsOf(event: Stripe.Event): StripeNews | null {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object;
      return {
        kind: "payment",
        rowId: session.metadata?.online_payment_id ?? null,
        sessionId: session.id,
        intentId: idOf(session.payment_intent),
      };
    }
    case "payment_intent.succeeded":
    case "payment_intent.payment_failed": {
      const intent = event.data.object;
      return {
        kind: "payment",
        rowId: intent.metadata.online_payment_id ?? null,
        sessionId: null,
        intentId: intent.id,
      };
    }
    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const intentId = idOf(event.data.object.payment_intent);
      return intentId
        ? { kind: "refund", rowId: null, sessionId: null, intentId }
        : null;
    }
    case "charge.dispute.created":
    case "charge.dispute.closed": {
      const dispute = event.data.object;
      const intentId = idOf(dispute.payment_intent);
      if (!intentId) return null;
      const dueBy = dispute.evidence_details.due_by;
      return {
        kind: "dispute",
        intentId,
        amountCents: dispute.amount,
        status:
          dispute.status === "lost"
            ? "lost"
            : ["won", "warning_closed", "prevented"].includes(dispute.status)
              ? "won"
              : "open",
        answerBy: dueBy ? new Date(dueBy * 1000).toISOString() : null,
      };
    }
    default:
      return null;
  }
}

let standIn: StripeGateway | null = null;
/** The browser tests run the whole server, with a stand-in for Stripe. */
export function setStripeForTests(gateway: StripeGateway): void {
  standIn = gateway;
}

export function createStripe(
  settings: NonNullable<Config["stripe"]>,
  logger: Logger,
): StripeGateway {
  if (standIn) return standIn;
  const stripe = new Stripe(settings.secretKey, {
    timeout: 20_000,
    maxNetworkRetries: 2,
    // Nothing about this server goes along with the requests.
    telemetry: false,
  });
  let keyRefused = false;

  /** Runs one call. A Stripe error holds much, so only its codes are logged. */
  async function ask<T>(what: string, call: () => Promise<T>): Promise<T> {
    try {
      const answer = await call();
      keyRefused = false;
      return answer;
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeError)) throw error;
      const { type, code, statusCode, requestId } = error;
      logger.warn(
        { what, type, code, statusCode, requestId },
        "Stripe said no",
      );
      if (
        error instanceof Stripe.errors.StripeAuthenticationError ||
        error instanceof Stripe.errors.StripePermissionError
      ) {
        keyRefused = true;
        throw new StripeProblem("unreachable", "Stripe refuses the key.");
      }
      if (code === "resource_missing") {
        throw new StripeProblem("unknown_record", plain(error.message));
      }
      const answered =
        statusCode !== undefined &&
        statusCode >= 400 &&
        statusCode < 500 &&
        statusCode !== 409 &&
        statusCode !== 429;
      throw new StripeProblem(
        answered ? "refused" : "unreachable",
        answered ? plain(error.message) : "Stripe did not answer.",
      );
    }
  }

  return {
    live: settings.live,
    keyRefused: () => keyRefused,

    async checkKey() {
      try {
        await ask("check the key", () =>
          stripe.checkout.sessions.list({ limit: 1 }),
        );
      } catch {
        // It is in the log, and Settings says so.
      }
    },

    async createPage(input) {
      const metadata = {
        online_payment_id: input.rowId,
        invoice_id: input.invoiceId,
      };
      const session = await ask("make a pay page", () =>
        stripe.checkout.sessions.create(
          {
            mode: "payment",
            submit_type: "pay",
            // Invoices are in dollars: no other currency, with its extra fee.
            adaptive_pricing: { enabled: false },
            line_items: [
              {
                quantity: 1,
                price_data: {
                  currency: "usd",
                  unit_amount: input.amountCents,
                  product_data: {
                    name: input.title,
                    description: input.details.slice(0, 300),
                  },
                },
              },
            ],
            // Only a card can be saved: a bank payment takes days each time.
            allowed_payment_method_types: input.save
              ? ["card"]
              : ["card", "us_bank_account"],
            ...(!input.save && {
              // The customer signs in to the bank. Typed numbers would first
              // wait days for a trial deposit.
              payment_method_options: {
                us_bank_account: { verification_method: "instant" },
              },
            }),
            wallet_options: { link: { display: "never" } },
            ...(input.save
              ? {
                  customer: input.save.stripeCustomerId,
                  custom_text: { submit: { message: input.save.words } },
                }
              : input.email && { customer_email: input.email }),
            success_url: input.paidUrl,
            cancel_url: input.backUrl,
            client_reference_id: input.rowId,
            metadata,
            payment_intent_data: {
              description: input.title,
              metadata,
              ...(input.save && { setup_future_usage: "off_session" }),
            },
          },
          // Another Stripe customer is another try.
          {
            idempotencyKey: `page-${input.rowId}-${input.save?.stripeCustomerId ?? ""}`,
          },
        ),
      );
      if (!session.url) throw new Error("Stripe made a page without address.");
      return {
        sessionId: session.id,
        url: session.url,
        expiresAt: new Date(session.expires_at * 1000),
      };
    },

    async closePage(sessionId) {
      try {
        await ask("close a pay page", () =>
          stripe.checkout.sessions.expire(sessionId),
        );
        return true;
      } catch (error) {
        if (error instanceof StripeProblem && error.kind !== "unreachable") {
          return false;
        }
        throw error;
      }
    },

    async readPage(sessionId) {
      const session = await ask("read a pay page", () =>
        stripe.checkout.sessions.retrieve(sessionId, {
          expand: ["payment_intent.payment_method"],
        }),
      );
      const amountCents = session.amount_total ?? 0;
      if (session.status === "expired") {
        return { ...nothing, status: "expired", amountCents };
      }
      const intent = session.payment_intent;
      if (!intent) return { ...nothing, status: "open", amountCents };
      if (typeof intent === "string") {
        throw new Error("Stripe left out the payment of a page.");
      }
      if (session.status !== "complete") {
        // Nothing declined: the customer is still busy, with their bank perhaps.
        return intent.last_payment_error
          ? { ...factsOf(intent), status: "open", amountCents }
          : { ...nothing, status: "open", amountCents };
      }
      return factsOf(intent);
    },

    async readPayment(intentId) {
      const intent = await ask("read a payment", () =>
        stripe.paymentIntents.retrieve(intentId, {
          expand: ["payment_method"],
        }),
      );
      return {
        rowId: intent.metadata.online_payment_id ?? null,
        facts: factsOf(intent),
      };
    },

    async chargeCard(input) {
      const metadata = {
        online_payment_id: input.rowId,
        invoice_id: input.invoiceId,
      };
      return ask("charge a saved card", async () => {
        try {
          return factsOf(
            await stripe.paymentIntents.create(
              {
                amount: input.amountCents,
                currency: "usd",
                customer: input.stripeCustomerId,
                payment_method: input.stripeCardId,
                allowed_payment_method_types: ["card"],
                off_session: true,
                confirm: true,
                description: input.title,
                metadata,
                expand: ["payment_method"],
              },
              { idempotencyKey: `charge-${input.rowId}` },
            ),
          );
        } catch (error) {
          // Declined: an answer like any other.
          if (!(error instanceof Stripe.errors.StripeCardError)) throw error;
          if (error.payment_intent) return factsOf(error.payment_intent);
          return {
            ...nothing,
            status: "failed",
            amountCents: input.amountCents,
            method: "card",
            reason: reasonOf(error),
          };
        }
      });
    },

    async refund(input) {
      return refundFacts(
        await ask("give money back", () =>
          stripe.refunds.create(
            {
              payment_intent: input.intentId,
              amount: input.amountCents,
              metadata: { online_refund_id: input.rowId },
            },
            { idempotencyKey: `refund-${input.rowId}` },
          ),
        ),
      );
    },

    async readRefunds(intentId) {
      const list = await ask("read refunds", () =>
        stripe.refunds.list({ payment_intent: intentId, limit: 100 }),
      );
      return list.data.map(refundFacts);
    },

    async createCustomer(input) {
      const customer = await ask("make a customer", () =>
        stripe.customers.create({
          name: input.name,
          ...(input.email && { email: input.email }),
          metadata: { customer_id: input.customerId },
        }),
      );
      return customer.id;
    },

    async removeCard(stripeCardId) {
      try {
        await ask("remove a card", () =>
          stripe.paymentMethods.detach(stripeCardId),
        );
      } catch (error) {
        // Gone already, or never at this account: that is what we want.
        if (!(error instanceof StripeProblem) || error.kind === "unreachable") {
          throw error;
        }
      }
    },

    readNews(body, signature) {
      if (!settings.webhookSecret) {
        throw new Error("STRIPE_WEBHOOK_SECRET is not set.");
      }
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(
          body,
          signature,
          settings.webhookSecret,
        );
      } catch (error) {
        if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
          throw new StripeProblem("refused", "The signature is wrong.");
        }
        throw error;
      }
      return event.livemode === settings.live ? newsOf(event) : null;
    },
  };
}
