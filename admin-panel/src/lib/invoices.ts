import type { Tone } from "@/components/ui";
import { date, localDay } from "@/lib/format";

/* Invoices and payments, as the API returns them. */

export type PaymentState =
  "draft" | "void" | "paid" | "part_paid" | "overdue" | "due";
export type PaymentMethod = "cash" | "check" | "bank_transfer" | "card";
export type ReportState = "none" | "in_progress" | "held" | "sent";

export const STATE_TONE: Record<PaymentState, Tone> = {
  draft: "neutral",
  void: "neutral",
  paid: "green",
  part_paid: "amber",
  overdue: "red",
  due: "amber",
};

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  check: "Check",
  bank_transfer: "Bank transfer",
  card: "Card",
};

export const CHANNEL_LABEL = { office: "Office", on_site: "On site" } as const;

export type InvoiceSummary = {
  id: string;
  number: number;
  label: string;
  status: "draft" | "sent" | "void";
  state: PaymentState;
  stateText: string;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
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
