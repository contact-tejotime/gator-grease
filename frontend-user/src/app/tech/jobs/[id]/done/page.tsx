import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, CheckRow, Pill } from "@/components/ui";
import { apiGet, requireRole } from "@/lib/api";
import { number, plural, time } from "@/lib/format";
import type { VisitSummary } from "@/lib/report";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Job complete" };

type Props = PageProps<"/tech/jobs/[id]/done">;

/** Technician 5. Job complete. */
export default function TechDonePage(props: Props) {
  return (
    <Suspense fallback={<MobileSkeleton wide />}>
      <TechDoneContent {...props} />
    </Suspense>
  );
}

async function TechDoneContent({ params }: Props) {
  await requireRole("technician");
  const { id } = await params;
  const summary = await apiGet<VisitSummary>(`/tech/jobs/${id}/summary`);
  const { report, next, timeZone } = summary;
  const done = summary.job.status === "completed";
  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.today}>Back to today</Link>
        <h1>{done ? "Job complete" : "Not completed yet"}</h1>
        <span className="muted">
          {summary.location.name}, job {summary.job.number}.
          {summary.finishedAt &&
            ` Finished ${time(summary.finishedAt, timeZone)}.`}
        </span>
      </header>
      <main className="mobile__body mobile__body--wide">
        <div className="columns">
          <div className="columns__main">
            <span className="label">Saved</span>
            {report && (
              <CheckRow checked={report.status !== "in_progress"}>
                <span>
                  Service report{" "}
                  {report.status === "in_progress"
                    ? "being filled in"
                    : "saved"}
                  , {report.answered} of {report.total} answered
                </span>
              </CheckRow>
            )}
            {report && (
              <CheckRow checked={report.photos > 0}>
                <span>
                  {plural(report.photos, "photo")} saved with the report
                </span>
              </CheckRow>
            )}
            {report?.signatures.map((signature) => (
              <CheckRow key={signature.role}>
                <span>
                  Signed by {signature.name}
                  {signature.role === "hauler" ? ", hauler" : ", customer"}
                </span>
              </CheckRow>
            ))}
            <div className="card stack gap-6">
              <span className="label">Gallons</span>
              <div className="spread">
                <span>Removed at this job</span>
                <b>{number(summary.gallons.total)} gal</b>
              </div>
              {summary.gallons.grayWater !== null && (
                <span className="muted">
                  Gray water {number(summary.gallons.grayWater)} gal
                  {summary.gallons.fog !== null &&
                    `, FOG ${number(summary.gallons.fog)} gal`}
                  .
                </span>
              )}
            </div>
          </div>
          <div className="columns__side">
            {summary.invoice ? (
              <div className="card stack gap-6">
                <span className="label">Invoice</span>
                <span>{summary.invoice.words}</span>
                {summary.invoice.held ? (
                  <Button
                    href={routes.tech.pay(summary.job.id)}
                    variant="secondary"
                  >
                    Take payment
                  </Button>
                ) : (
                  summary.invoice.state !== "paid" && (
                    <span className="muted">
                      The report goes to the customer when the invoice is paid.
                    </span>
                  )
                )}
              </div>
            ) : (
              <p className="muted">
                The report goes to the customer when the invoice is paid.
              </p>
            )}
            <span className="label">Next job</span>
            {next ? (
              <Link
                href={
                  next.jobId ? routes.tech.job(next.jobId) : routes.tech.today
                }
                className="card card--link stack gap-4"
              >
                <div className="spread">
                  <b>{time(next.startsAt, timeZone)}</b>
                  <Pill tone="neutral">
                    {next.status === "on_my_way" ? "On my way" : "Scheduled"}
                  </Pill>
                </div>
                <b className="text-lg">
                  {next.location ?? next.note ?? "Booking"}
                </b>
                <span className="muted">
                  {[next.address, next.city].filter(Boolean).join(", ")}
                  {next.estimatedGallons > 0 &&
                    `. About ${number(next.estimatedGallons)} gallons.`}
                </span>
              </Link>
            ) : (
              <p className="muted">Nothing else booked for you today.</p>
            )}
          </div>
        </div>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.tech.today} block>
          Back to today&apos;s jobs
        </Button>
      </footer>
    </>
  );
}
