import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Payment received" };

type Props = PageProps<"/pay/[invoiceId]/paid">;

export function generateStaticParams() {
  return [{ invoiceId: SAMPLE.invoiceId }];
}

/** Customer D. Paid, report released. */
export default function PaymentReceivedPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to an invoice shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <PaymentReceivedContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function PaymentReceivedContent({ params }: Pick<Props, "params">) {
  const { invoiceId } = await params;
  // The design shows one invoice. Replace this check with a data fetch.
  if (invoiceId !== SAMPLE.invoiceId) notFound();

  return (
    <>
      <header className="mobile__header">
        <span className="muted">Receipt from Gator Grease</span>
        <h1>Payment received</h1>
        <span className="muted">Invoice INV-0116, Bayside Grill</span>
      </header>
      <main className="mobile__body">
        <div className="card stack">
          <div className="spread">
            <span>Paid by card</span>
            <b className="text-xl">$395.00</b>
          </div>
          <div className="spread rule-top">
            <b>Balance due</b>
            <b>$0.00</b>
          </div>
          <span className="muted">
            23 December 2026. Receipt sent to billing@coastalkitchens.example.
          </span>
        </div>
        <div className="card stack gap-8 card--success">
          <b>Your service report is released</b>
          <span>
            Bayside Grill, service on 23 December 2026. 335 gallons removed. It
            is in your email and your portal.
          </span>
          <Button variant="secondary">Download service report</Button>
        </div>
        <div className="card stack gap-4">
          <span className="label">Grease waste manifest M-1033</span>
          <span>
            You kept the signed copy on the day of service. The completed
            manifest follows after disposal, within 30 days.
          </span>
        </div>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.customer.portal} block>
          Open my portal
        </Button>
      </footer>
    </>
  );
}
