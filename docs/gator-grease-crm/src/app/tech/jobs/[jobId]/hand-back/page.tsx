import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, CheckRow } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Cannot do this job" };

type Props = PageProps<"/tech/jobs/[jobId]/hand-back">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.handBackJobId }];
}

/** Technician 1a. Cannot do a job. */
export default function TechHandBackPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechHandBackContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TechHandBackContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.handBackJobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.today}>Back to today</Link>
        <h1>Cannot do this job</h1>
        <span className="muted">Gulf Pizza. Today, 1:00 PM.</span>
      </header>
      <main className="mobile__body gap-10">
        <p>
          Tell the office now, so the job can go to another time or another
          technician.
        </p>
        <span className="label">Why</span>
        <CheckRow checked={false} radio>
          <span>Truck is full or needs the disposal run first</span>
        </CheckRow>
        <CheckRow checked={false} radio>
          <span>Running late on the job before</span>
        </CheckRow>
        <CheckRow checked={false} radio>
          <span>Cannot get into the site</span>
        </CheckRow>
        <CheckRow radio>
          <span>Truck or equipment problem</span>
        </CheckRow>
        <CheckRow checked={false} radio>
          <span>Not available at that time</span>
        </CheckRow>
        <label className="label" htmlFor="why">
          Note for the office
        </label>
        <input
          className="field"
          id="why"
          defaultValue="Pump hose repair. Free from 2:30 PM."
        />
        <p className="muted" style={{ fontSize: 13 }}>
          The job leaves your list and shows on the office dashboard as needing
          a new booking. The customer hears from the office, not from you.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          href={routes.tech.today}
          variant="secondary"
          style={{ flex: 1, minHeight: 54 }}
        >
          Keep job
        </Button>
        <Button
          href={routes.office.handedBack(jobId)}
          style={{ flex: 2, minHeight: 54, fontSize: 16 }}
        >
          Tell the office
        </Button>
      </footer>
    </>
  );
}
