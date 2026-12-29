import type { AppContext } from "../context.ts";
import { dateLabel } from "../lib/dates.ts";
import { moneyLabel } from "../lib/money.ts";
import type { Company } from "../modules/company/company.ts";
import { METHOD_WORDS, termsWords } from "../modules/invoices/rules.ts";
import type { PaymentMethod } from "../modules/invoices/rules.ts";
import { loadLogo, Paper } from "./document.ts";

/** What an invoice PDF shows. Read from the database by the service. */
export type InvoiceDocument = {
  label: string;
  status: "draft" | "sent" | "void";
  issuedOn: string | null;
  dueOn: string | null;
  termsDays: number | null;
  billTo: string;
  places: string[];
  jobs: string[];
  poNumbers: string[];
  lines: { description: string; quantity: number; unitPriceCents: number }[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  /** Given back to the customer. */
  refundedCents: number;
  balanceCents: number;
  /** The customer can pay on the link. */
  payOnline: boolean;
  payments: { paidOn: string; method: PaymentMethod; amountCents: number }[];
  note: string | null;
  /** The service report waits for the payment. */
  reportHeld: boolean;
};

/** The invoice as a PDF, in the layout quotes and reports share. */
export async function invoicePdf(
  context: Pick<AppContext, "db" | "storage">,
  company: Company,
  invoice: InvoiceDocument,
): Promise<Buffer> {
  const paper = new Paper(
    company,
    await loadLogo(context, company),
    `Invoice ${invoice.label}`,
  );
  paper.title(
    `Invoice ${invoice.label}`,
    invoice.status === "void"
      ? "Void: this invoice was cancelled"
      : invoice.issuedOn
        ? `Issued ${dateLabel(invoice.issuedOn)}`
        : "Draft, not sent yet",
  );
  paper.facts([
    ["Bill to", invoice.billTo],
    [
      "Due",
      invoice.dueOn
        ? `${dateLabel(invoice.dueOn)} (${termsWords(invoice.termsDays).toLowerCase()})`
        : termsWords(invoice.termsDays),
    ],
    [
      invoice.places.length === 1 ? "Service address" : "Service addresses",
      invoice.places.join("\n"),
    ],
    ["Service", invoice.jobs.join("\n")],
    ["Purchase order", invoice.poNumbers.join(", ") || null],
  ]);
  paper.heading("Charges");
  paper.priceTable(
    invoice.lines,
    invoice,
    "Total",
    invoice.paidCents > 0
      ? [
          ["Paid", -invoice.paidCents],
          ["Balance due", invoice.balanceCents],
        ]
      : [["Balance due", invoice.balanceCents]],
  );
  if (invoice.payments.length > 0) {
    paper.heading("Payments received");
    for (const payment of invoice.payments) {
      paper.text(
        `${dateLabel(payment.paidOn)}: ${moneyLabel(payment.amountCents)} by ${METHOD_WORDS[payment.method]}`,
      );
    }
    if (invoice.refundedCents > 0) {
      paper.text(`Given back to you: ${moneyLabel(invoice.refundedCents)}`);
    }
  }
  if (invoice.status !== "void" && invoice.balanceCents > 0) {
    paper.heading("How to pay");
    if (invoice.payOnline) {
      paper.text(
        "Online, by card or from your bank account: use the button in our email.",
      );
    }
    if (company.paymentInstructions || !invoice.payOnline) {
      paper.text(
        company.paymentInstructions ??
          `Call us${company.phone ? ` on ${company.phone}` : ""} to pay by card, or pay the technician on the day.`,
      );
    }
  }
  if (invoice.note) paper.muted(invoice.note);
  if (invoice.reportHeld && invoice.balanceCents > 0) {
    paper.muted(
      "Your service report is released to you as soon as this invoice is paid in full.",
    );
  }
  return paper.finish(`${company.name}, invoice ${invoice.label}`);
}
