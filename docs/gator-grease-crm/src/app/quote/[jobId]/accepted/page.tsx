import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import {
  Button,
  Segmented,
  SegmentedOption,
  TimelineItem,
} from "@/components/ui";
import { SAMPLE } from "@/lib/routes";

export const metadata: Metadata = { title: "Quote accepted" };

type Props = PageProps<"/quote/[jobId]/accepted">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.quoteJobId }];
}

/** Customer B. Quote accepted. */
export default function QuoteAcceptedPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a quote shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <QuoteAcceptedContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function QuoteAcceptedContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one quote. Replace this check with a data fetch.
  if (jobId !== SAMPLE.quoteJobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <span className="muted">Estimate from Gator Grease</span>
        <h1>Quote accepted</h1>
        <span className="muted">Ocean Wok, job 18</span>
      </header>
      <main className="mobile__body">
        <div className="card stack gap-6 card--success">
          <b className="text-lg">Thank you, Lin.</b>
          <span>Monthly grease trap cleaning, $220.00 each visit.</span>
          <span className="muted">
            Accepted 21 December 2026 at 3:40 PM by typing &quot;Lin Chen&quot;.
            A copy is in your email.
          </span>
        </div>
        <span className="label">What happens next</span>
        <div className="card stack">
          <TimelineItem>
            <b>We send you appointment times</b>
            <span className="subline">
              By text and email, usually the same day
            </span>
          </TimelineItem>
          <TimelineItem>
            <b>The technician cleans the trap</b>
            <span className="subline">
              You sign on their phone and keep the manifest copy
            </span>
          </TimelineItem>
          <TimelineItem>
            <b>You get the invoice</b>
            <span className="subline">
              Your service report arrives once it is paid in full
            </span>
          </TimelineItem>
        </div>
        <span className="label">Best time for a visit</span>
        <Segmented label="Best time for a visit" block>
          <SegmentedOption active>Mornings</SegmentedOption>
          <SegmentedOption>Afternoons</SegmentedOption>
          <SegmentedOption>Any time</SegmentedOption>
        </Segmented>
      </main>
      <footer className="mobile__footer">
        <Button variant="secondary" style={{ flex: 1, minHeight: 54 }}>
          Download the signed quote
        </Button>
      </footer>
    </>
  );
}
