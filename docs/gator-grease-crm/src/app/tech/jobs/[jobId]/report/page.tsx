import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, CheckRow, Grid, ProgressBar } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Service report" };

type Props = PageProps<"/tech/jobs/[jobId]/report">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Technician 3. Service report. */
export default function TechReportPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechReportContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TechReportContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.job(jobId)}>Back to job</Link>
        <h1>Service report</h1>
        <span className="muted">Question 14 of 23</span>
      </header>
      <main className="mobile__body gap-8">
        <ProgressBar value={61} />
        <h2>Pumping, cleaning and inspection</h2>
        <p className="muted">Tick every check you completed</p>
        <CheckRow>
          <span>Grease and wastewater pumped, no gray water returned</span>
        </CheckRow>
        <CheckRow>
          <span>Bottom sludge and food debris removed</span>
        </CheckRow>
        <CheckRow>
          <span>All compartments cleaned</span>
        </CheckRow>
        <CheckRow checked={false}>
          <span>Accessible surfaces scraped</span>
        </CheckRow>
        <CheckRow checked={false}>
          <span>Inlet and outlet connections cleaned</span>
        </CheckRow>
        <span className="label" style={{ marginTop: 6 }}>
          Already entered
        </span>
        <div className="card" style={{ padding: 12 }}>
          <Grid columns={2} gap={8}>
            <span>
              Trap 1: <b>48 gal</b>
            </span>
            <span>
              Trap 2: <b>48 gal</b>
            </span>
            <span>
              Gray water: <b>70 gal</b>
            </span>
            <span>
              FOG: <b>26 gal</b>
            </span>
            <span>
              Grease: <b>3 in</b>
            </span>
            <span>
              Total: <b>96 gal</b>
            </span>
          </Grid>
        </div>
        <p className="muted">
          Total is added up from the traps. Photos upload again by themselves if
          the signal drops.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          href={routes.tech.job(jobId)}
          variant="secondary"
          style={{ flex: 1, minHeight: 54 }}
        >
          Previous
        </Button>
        <Button
          href={routes.tech.sign(jobId)}
          style={{ flex: 2, minHeight: 54, fontSize: 16 }}
        >
          Next
        </Button>
      </footer>
    </>
  );
}
