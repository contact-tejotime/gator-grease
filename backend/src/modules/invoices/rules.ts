import { addDays, daysBetween, type DateString } from "../../lib/dates.ts";
import { moneyLabel } from "../../lib/money.ts";

/* Invoice rules that need no database. */

/** "INV-0116". */
export const invoiceLabel = (number: number) =>
  `INV-${String(number).padStart(4, "0")}`;

/** How long "Take payment" holds the invoice on the technician's phone. */
export const HOLD_MINUTES = 30;

/** Stripe takes no payment below 50 cents. */
export const LEAST_ONLINE_CENTS = 50;

export type PaymentMethod = "cash" | "check" | "bank_transfer" | "card";

export const METHOD_WORDS: Record<PaymentMethod, string> = {
  cash: "cash",
  check: "check",
  bank_transfer: "bank transfer",
  card: "card",
};

/** "Paid in cash", "Paid by check". */
export const paidWords = (method: PaymentMethod) =>
  method === "cash" ? "Paid in cash" : `Paid by ${METHOD_WORDS[method]}`;

/** The day an invoice is due. Empty terms mean on receipt. */
export const dueOnOf = (issuedOn: DateString, termsDays: number | null) =>
  addDays(issuedOn, termsDays ?? 0);

/** "7 days" or "On receipt". */
export const termsWords = (termsDays: number | null) =>
  termsDays === null || termsDays === 0
    ? "Due on receipt"
    : `${termsDays} day${termsDays === 1 ? "" : "s"}`;

/**
 * Where the money stands. Worked out from the status, the payments and the
 * due date: paid and overdue are never stored.
 */
export type PaymentState =
  "draft" | "void" | "paid" | "part_paid" | "overdue" | "due";

export function paymentStateOf(
  invoice: {
    status: "draft" | "sent" | "void";
    totalCents: number;
    dueOn: DateString | null;
  },
  paidCents: number,
  today: DateString,
  /** A payment for the rest is on its way: it cannot be late anymore. */
  onItsWay = false,
): PaymentState {
  if (invoice.status === "draft") return "draft";
  if (invoice.status === "void") return "void";
  if (paidCents >= invoice.totalCents) return "paid";
  if (invoice.dueOn && invoice.dueOn < today && !onItsWay) return "overdue";
  return paidCents > 0 ? "part_paid" : "due";
}

/** The words of the payment pill: "Due in 7 days", "2 days overdue". */
export function paymentWords(
  state: PaymentState,
  input: {
    dueOn: DateString | null;
    balanceCents: number;
    lastMethod: PaymentMethod | null;
    paidCents?: number;
    refundedCents?: number;
    onItsWay?: boolean;
  },
  today: DateString,
): string {
  if (input.onItsWay) return "Payment on its way";
  switch (state) {
    case "draft":
      return "Draft";
    case "void":
      return "Void";
    case "paid": {
      const words = input.lastMethod ? paidWords(input.lastMethod) : "Paid";
      const back = input.refundedCents ?? 0;
      if (back <= 0) return words;
      return back >= (input.paidCents ?? 0)
        ? "Refunded"
        : `${words}, ${moneyLabel(back)} refunded`;
    }
    case "part_paid":
      return `Part paid, ${moneyLabel(input.balanceCents)} due`;
    case "overdue": {
      const late = input.dueOn ? daysBetween(input.dueOn, today) : 0;
      return `${late} day${late === 1 ? "" : "s"} overdue`;
    }
    case "due": {
      const left = input.dueOn ? daysBetween(today, input.dueOn) : 0;
      if (left <= 0) return "Due today";
      return `Due in ${left} day${left === 1 ? "" : "s"}`;
    }
  }
}

/**
 * A report the customer may download: released, on a paid invoice, or with
 * the company's hold switched off.
 */
export const reportOpen = (
  state: string | null,
  report: string | null,
  holdReportUntilPaid: boolean,
) => report === "sent" && (state === "paid" || !holdReportUntilPaid);
