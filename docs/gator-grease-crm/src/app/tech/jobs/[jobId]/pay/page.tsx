import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, CheckRow, Icon } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Take payment" };

type Props = PageProps<"/tech/jobs/[jobId]/pay">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Technician 4a. Payment on site. */
export default function TechPaymentPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechPaymentContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TechPaymentContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.sign(jobId)}>Back to signatures</Link>
        <h1>Take payment</h1>
        <span className="muted">Palm Diner, job 17</span>
      </header>
      <main className="mobile__body gap-10">
        <div className="card stack">
          <div className="spread">
            <span>Monthly cleaning, contract price</span>
            <b>$170.00</b>
          </div>
          <div className="spread rule-top">
            <b>Balance due</b>
            <b className="text-xl">$170.00</b>
          </div>
        </div>
        <span className="label">How the customer pays</span>
        <CheckRow radio>
          <span>Card, on the card reader</span>
        </CheckRow>
        <CheckRow checked={false} radio>
          <span>Customer&apos;s own phone, QR code or link</span>
        </CheckRow>
        <CheckRow checked={false} radio>
          <span>Cash</span>
        </CheckRow>
        <CheckRow checked={false} radio>
          <span>Check</span>
        </CheckRow>
        <div className="card stack gap-4 card--notice">
          <b>Paid in full means report sent</b>
          <span>
            The service report goes to the customer as soon as this payment is
            recorded.
          </span>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          Not paying now? Skip this step. The invoice goes to the customer by
          email and text.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          href={routes.tech.done(jobId)}
          variant="secondary"
          style={{ flex: 1, minHeight: 54 }}
        >
          Skip
        </Button>
        <Button
          href={routes.tech.done(jobId)}
          style={{ flex: 2, minHeight: 54, fontSize: 16 }}
        >
          <Icon name="card" /> Charge $170.00
        </Button>
      </footer>
    </>
  );
}
