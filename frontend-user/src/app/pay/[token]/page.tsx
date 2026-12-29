import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DeadLink } from "@/components/mobile/DeadLink";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { PayInvoice } from "@/components/customer/PayInvoice";
import { PayOnline } from "@/components/customer/PayOnline";
import { apiFind } from "@/lib/api";
import { money } from "@/lib/format";
import {
  dueWords,
  invoicePath,
  servedWords,
  type PublicInvoice,
} from "@/lib/invoices";
import { routes } from "@/lib/routes";
import { phoneLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Your invoice" };

type Props = PageProps<"/pay/[token]">;

/** Customer C. The invoice: what it is for, the balance and how to pay. */
export default function InvoicePage({ params }: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <InvoiceContent params={params} />
    </Suspense>
  );
}

async function InvoiceContent({ params }: Pick<Props, "params">) {
  const { token } = await params;
  const invoice = await apiFind<PublicInvoice>(invoicePath(token));
  if (!invoice) return <DeadLink what="your invoice" />;
  if (invoice.state === "paid") redirect(routes.customer.paid(token));
  const { company } = invoice;
  const call = company.phone
    ? `Call us at ${phoneLabel(company.phone)}`
    : "Contact us";
  // The page to pay online says how that works. This is for the other ways.
  const howToPay =
    invoice.state === "void" || invoice.demoPayments || invoice.onItsWay
      ? null
      : (invoice.paymentInstructions ??
        (invoice.online
          ? null
          : `${call} to pay by card, or pay the technician at your next visit.`));
  const header = (
    <header className="mobile__header">
      <span className="muted">Invoice from {company.name}</span>
      <h1>Invoice {invoice.label}</h1>
      <span className="muted">{servedWords(invoice)}</span>
    </header>
  );
  const charges = (
    <>
      {invoice.state === "void" && (
        <div className="card stack gap-6">
          <b>This invoice was cancelled</b>
          <span>You do not need to pay it. {call} if you have a question.</span>
        </div>
      )}
      {invoice.onItsWay && (
        <div className="card stack gap-6 card--success">
          <b>Your payment is on its way</b>
          <span>
            You do not need to do anything. From a bank account it can take up
            to 4 business days. We email you the receipt
            {invoice.reportHeld ? " and your service report" : ""} when it has
            arrived.
          </span>
        </div>
      )}
      <div className="card stack">
        {invoice.lines.map((line, index) => (
          <div className="spread" key={index}>
            <span>
              {line.quantity > 1 && `${line.quantity} x `}
              {line.description}
            </span>
            <b>{money(line.quantity * line.unitPriceCents)}</b>
          </div>
        ))}
        {invoice.taxCents > 0 && (
          <div className="spread">
            <span className="muted">Tax</span>
            <span>{money(invoice.taxCents)}</span>
          </div>
        )}
        {invoice.paidCents > 0 && (
          <div className="spread">
            <span className="muted">Paid</span>
            <span>{money(-invoice.paidCents)}</span>
          </div>
        )}
        {invoice.state !== "void" && (
          <>
            <div className="spread rule-top">
              <b>Balance due</b>
              <b className="text-xl">{money(invoice.balanceCents)}</b>
            </div>
            <span className={invoice.state === "overdue" ? "" : "muted"}>
              {dueWords(invoice)}
            </span>
          </>
        )}
      </div>
    </>
  );
  const rest = (
    <>
      {howToPay && (
        <div className="card stack gap-6">
          <span className="label">
            {invoice.online ? "Other ways to pay" : "How to pay"}
          </span>
          <span className="pre-line">{howToPay}</span>
          <span className="muted">
            Please write {invoice.label} with your payment.
          </span>
        </div>
      )}
      {invoice.state !== "void" && !invoice.onItsWay && invoice.reportHeld && (
        <div className="card stack gap-4 card--notice">
          <b>Your service report is ready</b>
          <span>
            It is emailed to you as soon as this invoice is paid in full.
          </span>
        </div>
      )}
      <a
        className="link-button"
        href={`/api/v1${invoicePath(token)}/pdf`}
        target="_blank"
      >
        Download the invoice PDF
      </a>
    </>
  );
  return (
    <>
      {header}
      {invoice.online ? (
        <PayOnline
          token={token}
          balanceCents={invoice.balanceCents}
          online={invoice.online}
          after={rest}
        >
          {charges}
        </PayOnline>
      ) : invoice.demoPayments ? (
        <PayInvoice token={token} balanceCents={invoice.balanceCents}>
          {charges}
          {rest}
        </PayInvoice>
      ) : (
        <main className="mobile__body">
          {charges}
          {rest}
        </main>
      )}
    </>
  );
}
