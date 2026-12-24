import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, TextButton } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Quote for Ocean Wok" };

type Props = PageProps<"/quote/[jobId]">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.quoteJobId }];
}

/** Customer A. Accept quote. */
export default function QuotePage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a quote shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <QuoteContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function QuoteContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one quote. Replace this check with a data fetch.
  if (jobId !== SAMPLE.quoteJobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <span className="muted">Estimate from Gator Grease</span>
        <h1>Quote for Ocean Wok</h1>
        <span className="muted">Job 18, sent 21 December 2026</span>
      </header>
      <main className="mobile__body">
        <div className="card stack">
          <span className="label">Service</span>
          <p>
            Monthly grease trap cleaning for 1 inside trap of 100 gallons, with
            photos, measurements and a signed service report.
          </p>
          <div className="spread">
            <span>Trap cleaning, 51 to 100 gallons</span>
            <b>$220.00</b>
          </div>
          <div className="spread">
            <span className="muted">How often</span>
            <span>Every month</span>
          </div>
          <div className="spread rule-top">
            <b>Each visit, tax included</b>
            <b className="text-xl">$220.00</b>
          </div>
        </div>
        <TextButton>Download the PDF</TextButton>
        <label className="label" htmlFor="sg">
          Type your full name to accept
        </label>
        <input
          className="field field--signature"
          id="sg"
          defaultValue="Lin Chen"
        />
        <p className="muted">
          By accepting you approve this estimate. We will then send you
          appointment times.
        </p>
        <Button variant="secondary" style={{ width: "100%" }}>
          Ask a question
        </Button>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.customer.quoteAccepted(jobId)} block>
          Accept quote
        </Button>
      </footer>
    </>
  );
}
