import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, CheckRow, Pill, ProgressBar } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Job complete" };

type Props = PageProps<"/tech/jobs/[jobId]/done">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Technician 5. Job complete. */
export default function TechDonePage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechDoneContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TechDoneContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.today}>Back to today</Link>
        <h1>Job complete</h1>
        <span className="muted">Palm Diner, job 17. Finished 11:22 AM.</span>
      </header>
      <main className="mobile__body">
        <span className="label">Saved and sent</span>
        <CheckRow>
          <span>Service report saved, 23 of 23 answered</span>
        </CheckRow>
        <CheckRow>
          <span>Manifest M-1034 copy emailed to Ken Wu</span>
        </CheckRow>
        <CheckRow>
          <span>Invoice INV-0117 sent to Coastal Kitchens</span>
        </CheckRow>
        <div className="card stack gap-6">
          <span className="label">Truck load L-0042</span>
          <div className="spread">
            <span>Added from this job</span>
            <b>96 gal</b>
          </div>
          <ProgressBar value={74} />
          <span className="muted">
            736 of 1,000 gallons on Truck 1. Room for 264 more.
          </span>
        </div>
        <span className="label">Next job</span>
        <Link
          href={routes.tech.job(SAMPLE.jobId)}
          className="card card--link stack gap-4"
        >
          <div className="spread">
            <b>1:00 PM</b>
            <Pill tone="neutral">Scheduled</Pill>
          </div>
          <b className="text-lg">Gulf Pizza</b>
          <span className="muted">
            27 Shell Ave, Fort Myers. About 90 gallons, fits on the truck.
          </span>
        </Link>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.tech.today} block>
          Back to today&apos;s jobs
        </Button>
      </footer>
    </>
  );
}
