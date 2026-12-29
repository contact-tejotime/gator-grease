import { date } from "@/lib/format";

/* Invoices on the technician's phone and on the customer's link. */

export type PaymentState =
  "draft" | "void" | "paid" | "part_paid" | "overdue" | "due";
export type PaymentMethod = "cash" | "check" | "bank_transfer" | "card";

/** "Paid in cash", "Paid by check": how the money came in. */
export const METHOD_WORDS: Record<PaymentMethod, string> = {
  cash: "in cash",
  check: "by check",
  bank_transfer: "by bank transfer",
  card: "by card",
};

/** The payment screen after "Take payment". */
export type TechPayment = {
  job: { id: string; number: number; place: string; address: string };
  invoice: {
    label: string;
    state: PaymentState;
    stateText: string;
    totalCents: number;
    paidCents: number;
    balanceCents: number;
    /** From a bank account, or a saved card that is being charged. */
    onItsWay: boolean;
    heldUntil: string | null;
  } | null;
  sendsTo: string[];
  /** Why no payment can be taken here, if so. */
  blocked: string | null;
  methods: ("cash" | "check" | "card")[];
  /** The customer can scan a code and pay on their own phone. */
  payByPhone: boolean;
  /** "Visa ending 4242": charged by itself when nobody pays on site. */
  savedCard: string | null;
  holdMinutes: number;
};

export type Delivery = {
  channel: "email" | "text";
  to: string;
  status: "queued" | "not_configured";
};

export type TechPaymentAnswer = {
  balanceCents: number;
  receipt: Delivery[];
  invoiceSent: Delivery[];
};

/** The invoice link the customer opens. */
export type PublicInvoice = {
  company: {
    name: string;
    phone: string | null;
    email: string | null;
    timeZone: string;
  };
  label: string;
  state: Exclude<PaymentState, "draft">;
  stateText: string;
  issuedOn: string | null;
  dueOn: string | null;
  terms: string;
  billTo: string;
  jobs: {
    id: string;
    number: number;
    place: string;
    address: string;
    description: string;
    servedOn: string | null;
    gallons: number | null;
    report: "ready" | "held" | "none";
  }[];
  lines: { description: string; quantity: number; unitPriceCents: number }[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  /** Given back after it was paid. It is not owed again. */
  refundedCents: number;
  balanceCents: number;
  payments: { paidOn: string; method: PaymentMethod; amountCents: number }[];
  paymentInstructions: string | null;
  reportHeld: boolean;
  /** The demo pay form is on: Pay marks the invoice paid, nothing is charged. */
  demoPayments: boolean;
  /** The customer can pay now, on Stripe's page. */
  online: {
    /** False: a test, no real money moves. */
    live: boolean;
    /** What the customer agrees to when they save the card. */
    saveCardWords: string;
    cardSaved: boolean;
  } | null;
  /** The whole balance is on its way: nothing to do. */
  onItsWay: boolean;
  /** Stripe did not answer just now: a payment may be missing here. */
  unsure: boolean;
};

export const invoicePath = (token: string) => `/public/invoices/${token}`;

/** "Bayside Grill, service on 23 Dec 2026", or the visits of a combined one. */
export function servedWords(invoice: PublicInvoice): string {
  const [first] = invoice.jobs;
  if (invoice.jobs.length === 1 && first) {
    return first.servedOn
      ? `${first.place}, service on ${date(first.servedOn)}`
      : first.place;
  }
  const places = [...new Set(invoice.jobs.map((job) => job.place))];
  return `${invoice.jobs.length} visits at ${places.join(", ")}`;
}

/** "Due in 7 days, on 1 Jan 2027." or "2 days overdue. It was due on 23 Dec." */
export function dueWords(
  invoice: Pick<PublicInvoice, "state" | "stateText" | "dueOn" | "onItsWay">,
): string {
  if (invoice.onItsWay) return `${invoice.stateText}.`;
  const on = invoice.dueOn ? date(invoice.dueOn) : null;
  switch (invoice.state) {
    case "overdue":
      return on
        ? `${invoice.stateText}. It was due on ${on}.`
        : `${invoice.stateText}.`;
    case "due":
      return on && invoice.stateText !== "Due today"
        ? `${invoice.stateText}, on ${on}.`
        : `${invoice.stateText}.`;
    case "part_paid":
      return on ? `${invoice.stateText}, by ${on}.` : `${invoice.stateText}.`;
    default:
      return `${invoice.stateText}.`;
  }
}
