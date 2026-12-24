import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Sign and complete" };

type Props = PageProps<"/tech/jobs/[jobId]/sign">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Technician 4. Sign and complete. */
export default function TechSignPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechSignContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TechSignContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.report(jobId)}>Back to report</Link>
        <h1>Sign and complete</h1>
        <span className="muted">Palm Diner, job 17</span>
      </header>
      <main className="mobile__body">
        <div className="card stack gap-4">
          <span className="label">Summary</span>
          <span>96 gallons removed from 2 traps</span>
          <span>Completed without exceptions. 6 photos added.</span>
        </div>
        <span className="label">Hauler signature</span>
        <p className="muted">
          I certify that the pickup and service information above is accurate.
        </p>
        <div className="signature-pad signature-pad--signed">Luis R.</div>
        <span className="muted">Printed name: Luis Ramos</span>
        <label className="label" htmlFor="cn">
          Customer name
        </label>
        <input className="field" id="cn" defaultValue="Ken Wu" />
        <span className="label">Customer acknowledgment, optional</span>
        <div className="signature-pad muted">Sign here with a finger</div>
        <p className="muted">
          The customer gets the signed manifest copy now. The service report is
          sent after payment.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          href={routes.tech.pay(jobId)}
          variant="secondary"
          style={{ flex: 1, minHeight: 54 }}
        >
          Take payment
        </Button>
        <Button
          href={routes.tech.done(jobId)}
          style={{ flex: "1.4", minHeight: 54, fontSize: 16 }}
        >
          Complete job
        </Button>
      </footer>
    </>
  );
}
