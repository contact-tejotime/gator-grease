import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, CheckRow } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Palm Diner" };

type Props = PageProps<"/tech/jobs/[jobId]">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Technician 2. Job steps. */
export default function TechJobPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechJobContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TechJobContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.today}>Back to today</Link>
        <h1>Palm Diner</h1>
        <span className="muted">
          Job 17, 10:30 AM. 2 inside traps, 50 gal each.
        </span>
      </header>
      <main className="mobile__body gap-8">
        <div className="row">
          <Button variant="secondary" style={{ flex: 1 }}>
            Navigate
          </Button>
          <Button variant="secondary" style={{ flex: 1 }}>
            Call Ken
          </Button>
        </div>
        <p className="muted">Back door on the alley. Gate code 4471.</p>
        <span className="label">Steps</span>
        <CheckRow interactive>
          <span className="fw-semibold">On my way</span>
        </CheckRow>
        <CheckRow interactive>
          <span className="fw-semibold">Start job</span>
        </CheckRow>
        <CheckRow href={routes.tech.photos(jobId)}>
          <span className="fw-semibold">Before photos</span>
        </CheckRow>
        <CheckRow href={routes.tech.report(jobId)}>
          <span className="fw-semibold">Measurements and gallons</span>
        </CheckRow>
        <CheckRow checked={false} current href={routes.tech.report(jobId)}>
          <span className="fw-semibold">Cleaning checklist</span>
        </CheckRow>
        <CheckRow checked={false} href={routes.tech.report(jobId)}>
          <span className="fw-semibold">After photos</span>
        </CheckRow>
        <CheckRow checked={false} href={routes.tech.sign(jobId)}>
          <span className="fw-semibold">Customer signature</span>
        </CheckRow>
        <p className="muted">Answers save as a draft by themselves.</p>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.tech.report(jobId)} block>
          Continue service report
        </Button>
      </footer>
    </>
  );
}
