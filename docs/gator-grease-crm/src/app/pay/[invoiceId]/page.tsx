import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, CheckRow } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Invoice INV-0116" };

type Props = PageProps<"/pay/[invoiceId]">;

export function generateStaticParams() {
  return [{ invoiceId: SAMPLE.invoiceId }];
}

/** Customer C. Pay invoice. */
export default function PayInvoicePage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to an invoice shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <PayInvoiceContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function PayInvoiceContent({ params }: Pick<Props, "params">) {
  const { invoiceId } = await params;
  // The design shows one invoice. Replace this check with a data fetch.
  if (invoiceId !== SAMPLE.invoiceId) notFound();

  return (
    <>
      <header className="mobile__header">
        <span className="muted">Invoice from Gator Grease</span>
        <h1>Invoice INV-0116</h1>
        <span className="muted">
          Bayside Grill, service on 23 December 2026
        </span>
      </header>
      <main className="mobile__body">
        <div className="card stack">
          <div className="spread">
            <span>Trap cleaning, 301 to 400 gallons</span>
            <b>$395.00</b>
          </div>
          <div className="spread rule-top">
            <b>Balance due</b>
            <b className="text-xl">$395.00</b>
          </div>
          <span className="muted">Due in 7 days</span>
        </div>
        <span className="label">How to pay</span>
        <CheckRow radio>
          <span>Card</span>
        </CheckRow>
        <CheckRow checked={false} radio>
          <span>Bank transfer</span>
        </CheckRow>
        <label className="label" htmlFor="cd">
          Card number
        </label>
        <input className="field" id="cd" placeholder="1234 1234 1234 1234" />
        <CheckRow checked={false}>
          <span>Save card for automatic payment</span>
        </CheckRow>
        <div className="card stack gap-4 card--notice">
          <b>Your service report is ready</b>
          <span>
            It is emailed to you and added to your portal as soon as this
            invoice is paid in full.
          </span>
        </div>
        <Link href={routes.customer.portal}>Open my portal</Link>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.customer.paid(invoiceId)} block>
          Pay $395.00
        </Button>
      </footer>
    </>
  );
}
