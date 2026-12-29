import type { Tone } from "@/components/ui";
import { date, localDay, money } from "@/lib/format";

/* Invoices and payments, as the API returns them. */

export type PaymentState =
  "draft" | "void" | "paid" | "part_paid" | "overdue" | "due";
export type PaymentMethod = "cash" | "check" | "bank_transfer" | "card";
export type ReportState = "none" | "in_progress" | "held" | "sent";

const STATE_TONE: Record<PaymentState, Tone> = {
  draft: "neutral",
  void: "neutral",
  paid: "green",
  part_paid: "amber",
  overdue: "red",
  due: "amber",
};

/** The color of an invoice. Blue: its payment is on the way. */
export const stateTone = (
  invoice: Pick<InvoiceSummary, "state" | "onItsWay">,
): Tone => (invoice.onItsWay ? "blue" : STATE_TONE[invoice.state]);

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  check: "Check",
  bank_transfer: "Bank transfer",
  card: "Card",
};

export const CHANNEL_LABEL = {
  office: "Office",
  on_site: "On site",
  online: "Online",
} as const;

export type InvoiceSummary = {
  id: string;
  number: number;
  label: string;
  status: "draft" | "sent" | "void";
  state: PaymentState;
  stateText: string;
  totalCents: number;
  paidCents: number;
  /** Given back after it was paid. It is not owed again. */
  refundedCents: number;
  balanceCents: number;
  /** A payment for the whole balance is on its way. */
  onItsWay: boolean;
  issuedOn: string | null;
  dueOn: string | null;
  sentAt: string | null;
  heldUntil: string | null;
  lastMethod: PaymentMethod | null;
  lastPaidAt: string | null;
};

export type InvoiceRow = InvoiceSummary & {
  customer: string;
  place: string | null;
  combined: boolean;
  jobs: {
    id: string;
    number: number;
    report: ReportState;
    reportSentAt: string | null;
  }[];
};

export type InvoiceView =
  "unpaid" | "overdue" | "draft" | "paid" | "void" | "all";

export type InvoiceList = {
  today: string;
  totals: {
    awaitingCents: number;
    overdueCount: number;
    paidThisMonthCents: number;
    reportsReleased: number;
    reportsHeld: number;
  };
  counts: Record<Exclude<InvoiceView, "all">, number>;
  invoices: InvoiceRow[];
};

export type InvoiceLine = {
  id: string;
  jobId: string | null;
  description: string;
  quantity: number;
  unitPriceCents: number;
};

export type OnlineRefund = {
  id: string;
  createdAt: string;
  /** asked: Stripe has not answered yet. */
  status: "asked" | "pending" | "done" | "failed";
  amountCents: number;
  /** Null when it was made on Stripe's own site. */
  reason: string | null;
  madeBy: string | null;
};

export type OnlinePayment = {
  id: string;
  createdAt: string;
  /** The payment on the invoice, once the money is there. */
  paymentId: string | null;
  kind: "checkout" | "saved_card";
  status: "processing" | "paid" | "failed";
  /** False: a test, no real money moved. */
  live: boolean;
  amountCents: number;
  method: "card" | "bank_transfer" | null;
  /** "Visa ending 4242" */
  label: string | null;
  /** Why it failed. */
  reason: string | null;
  /** What a person must look at. */
  problem: string | null;
  /** The customer's bank asks for the money back. */
  dispute: "open" | "won" | "lost" | null;
  disputedCents: number;
  refundedCents: number;
  refundableCents: number;
  refunds: OnlineRefund[];
};

/** Stripe takes no payment below this. */
export const LEAST_ONLINE_CENTS = 50;

/** Where an online payment stands. */
export function onlinePill(payment: OnlinePayment): {
  label: string;
  tone: Tone;
} {
  if (payment.status === "processing") {
    return { label: "On its way", tone: "blue" };
  }
  if (payment.status === "failed") return { label: "Failed", tone: "red" };
  if (payment.dispute === "open") return { label: "Disputed", tone: "red" };
  if (payment.dispute === "lost") {
    return { label: "Taken back by the bank", tone: "red" };
  }
  if (payment.refundedCents >= payment.amountCents) {
    return { label: "Refunded", tone: "neutral" };
  }
  return payment.refundedCents > 0
    ? { label: "Partly refunded", tone: "green" }
    : { label: "Paid", tone: "green" };
}

/** "$50.00 given back on 24 Dec 2026 by Dana: wrong price." */
export function refundWords(refund: OnlineRefund, timeZone: string): string {
  const amount = money(refund.amountCents);
  const on = date(localDay(refund.createdAt, timeZone));
  const who = refund.madeBy ? ` by ${refund.madeBy}` : " on Stripe's site";
  const why = refund.reason ? `: ${refund.reason}` : "";
  switch (refund.status) {
    case "asked":
      return `Refund of ${amount} on ${on}${who} waits for Stripe's answer${why}`;
    case "pending":
      return `Refund of ${amount} on ${on}${who} is on its way${why}`;
    case "done":
      return `${amount} given back on ${on}${who}${why}`;
    case "failed":
      return `Refund of ${amount} on ${on}${who} did not go through${why}`;
  }
}

export type InvoiceRecord = {
  today: string;
  timeZone: string;
  invoice: InvoiceSummary & {
    customerId: string;
    locationId: string | null;
    combined: boolean;
    subtotalCents: number;
    taxCents: number;
    taxRateBasisPoints: number;
    termsDays: number | null;
    terms: string;
    note: string | null;
    sentBy: string | null;
    voidedAt: string | null;
    voidedBy: string | null;
    voidReason: string | null;
    createdAt: string;
  };
  customer: {
    id: string;
    name: string;
    billingName: string | null;
    documentsEmail: string | null;
    termsDays: number | null;
    invoiceMode: "per_visit" | "combined";
  };
  jobs: {
    id: string;
    number: number;
    status: string;
    description: string;
    place: string;
    address: string;
    servedOn: string | null;
    report: ReportState;
    reportSentAt: string | null;
    gallons: number | null;
  }[];
  lines: InvoiceLine[];
  payments: {
    id: string;
    amountCents: number;
    method: PaymentMethod;
    channel: keyof typeof CHANNEL_LABEL;
    reference: string | null;
    note: string | null;
    paidAt: string;
    takenBy: string | null;
  }[];
  online: {
    /** Customers can pay on the invoice link. */
    on: boolean;
    payments: OnlinePayment[];
    savedCard: {
      label: string;
      expiry: string | null;
      /** False: a visit on this invoice was before the customer agreed. */
      coversVisits: boolean;
    } | null;
  };
  recipients: { name: string; emails: string[]; mobile: string | null };
  paymentInstructions: string | null;
};

export type ReadyJob = {
  id: string;
  number: number;
  customerId: string;
  customer: string;
  invoiceMode: "per_visit" | "combined";
  place: string;
  description: string;
  servedOn: string | null;
  totalCents: number;
};

/** What the service report pill says for the jobs of an invoice. */
export function reportPill(
  jobs: { report: ReportState; reportSentAt: string | null }[],
  timeZone: string,
): { label: string; tone: Tone } {
  if (jobs.length === 0) return { label: "No job", tone: "neutral" };
  if (jobs.every((job) => job.report === "sent")) {
    const last = jobs
      .map((job) => job.reportSentAt)
      .filter((value): value is string => value !== null)
      .sort()
      .at(-1);
    return {
      label: last
        ? `Sent ${date(localDay(last, timeZone), { year: undefined })}`
        : "Sent",
      tone: "green",
    };
  }
  if (jobs.some((job) => job.report === "held")) {
    return { label: "Held", tone: "amber" };
  }
  return { label: "Not ready", tone: "neutral" };
}
