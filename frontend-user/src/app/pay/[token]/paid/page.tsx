import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LookAgain } from "@/components/customer/LookAgain";
import { DeadLink } from "@/components/mobile/DeadLink";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { apiFind } from "@/lib/api";
import { date, money, number } from "@/lib/format";
import { invoicePath, METHOD_WORDS, type PublicInvoice } from "@/lib/invoices";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Payment received" };

type Props = PageProps<"/pay/[token]/paid">;

/**
 * Customer D. Paid in full: the receipt, and the service report. Stripe's page
 * brings the customer back here, so the API first asks Stripe how it went.
 */
export default function PaidPage({ params }: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <PaidContent params={params} />
    </Suspense>
  );
}

async function PaidContent({ params }: Pick<Props, "params">) {
  const { token } = await params;
  const invoice = await apiFind<PublicInvoice>(
    `${invoicePath(token)}?check=true`,
  );
  if (!invoice) return <DeadLink what="your invoice" />;
  if (invoice.state !== "paid") {
    if (!invoice.unsure) redirect(routes.customer.pay(token));
    return (
      <>
        <header className="mobile__header">
          <span className="muted">Invoice from {invoice.company.name}</span>
          <h1>Checking your payment</h1>
          <span className="muted">Invoice {invoice.label}</span>
        </header>
        <main className="mobile__body">
          <div className="card stack gap-6">
            <b>Please do not pay again</b>
            <span>
              We cannot see your payment yet. This page looks again by itself.
              You can close it too: we email you the receipt.
            </span>
          </div>
          <LookAgain seconds={5} />
        </main>
      </>
    );
  }
  const places = [...new Set(invoice.jobs.map((job) => job.place))];
  const allBack =
    invoice.refundedCents > 0 && invoice.refundedCents >= invoice.paidCents;
  const ready = invoice.jobs.filter((job) => job.report === "ready");
  return (
    <>
      <header className="mobile__header">
        <span className="muted">Receipt from {invoice.company.name}</span>
        <h1>{allBack ? "Payment refunded" : "Payment received"}</h1>
        <span className="muted">
          Invoice {invoice.label}, {places.join(", ")}
        </span>
      </header>
      <main className="mobile__body">
        <div className="card stack">
          {invoice.payments.map((payment, index) => (
            <div className="spread" key={index}>
              <span>
                Paid {METHOD_WORDS[payment.method]}
                <span className="subline">{date(payment.paidOn)}</span>
              </span>
              <b className={invoice.payments.length === 1 ? "text-xl" : ""}>
                {money(payment.amountCents)}
              </b>
            </div>
          ))}
          {invoice.refundedCents > 0 && (
            <div className="spread">
              <span>Given back to you</span>
              <b>{money(-invoice.refundedCents)}</b>
            </div>
          )}
          <div className="spread rule-top">
            <b>Balance due</b>
            <b>{money(0)}</b>
          </div>
        </div>
        {ready.map((job) => (
          <div className="card stack gap-8 card--success" key={job.id}>
            <b>Your service report is released</b>
            <span>
              {job.place}
              {job.servedOn ? `, service on ${date(job.servedOn)}` : ""}.
              {job.gallons !== null
                ? ` ${number(job.gallons)} gallons removed.`
                : ""}{" "}
              It is in your email too.
            </span>
            <a
              className="btn btn--secondary"
              href={`/api/v1${invoicePath(token)}/report?jobId=${job.id}`}
              target="_blank"
            >
              Download service report
            </a>
          </div>
        ))}
        <a
          className="link-button"
          href={`/api/v1${invoicePath(token)}/pdf`}
          target="_blank"
        >
          Download the paid invoice
        </a>
      </main>
    </>
  );
}
