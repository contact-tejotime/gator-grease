import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { JobSteps } from "@/components/tech/JobSteps";
import { Button, Notice } from "@/components/ui";
import { apiGet, requireRole } from "@/lib/api";
import { money, number, plural, time } from "@/lib/format";
import { routes } from "@/lib/routes";
import { techPath, type TechJob } from "@/lib/scheduling";
import { phoneLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Job" };

type Props = PageProps<"/tech/jobs/[id]">;

/** Technician 2. One job and its steps. */
export default function TechJobPage({ params }: Props) {
  return (
    <Suspense fallback={<MobileSkeleton wide />}>
      <TechJobContent params={params} />
    </Suspense>
  );
}

const KINDS = {
  inside_trap: "inside trap",
  outside_interceptor: "interceptor",
};

/** The traps start a sentence of their own. */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

async function TechJobContent({ params }: Pick<Props, "params">) {
  await requireRole("technician");
  const { id } = await params;
  const view = await apiGet<TechJob>(techPath(id));
  const { job, booking, location, traps, prices, handBack } = view;
  const contact = location.contactName
    ? { name: location.contactName, phone: location.contactPhone }
    : location.managerName
      ? { name: location.managerName, phone: location.managerPhone }
      : null;
  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.today}>Back to today</Link>
        <h1>{location.name}</h1>
        <span className="muted">
          Job {job.number}
          {booking && `, ${time(booking.startsAt, view.timeZone)}`}.{" "}
          {traps.length > 0
            ? sentence(
                traps
                  .map(
                    (trap) =>
                      `${KINDS[trap.kind]} ${number(trap.capacityGallons)} gal`,
                  )
                  .join(", "),
              )
            : job.description}
          .
        </span>
      </header>
      <main className="mobile__body mobile__body--wide gap-8">
        <div className="columns">
          <div className="columns__side">
            <div className="row">
              <a
                className="btn btn--secondary"
                style={{ flex: 1 }}
                href={location.mapsUrl}
                target="_blank"
                rel="noreferrer"
              >
                Navigate
              </a>
              {contact?.phone ? (
                <a
                  className="btn btn--secondary"
                  style={{ flex: 1 }}
                  href={`tel:${contact.phone}`}
                >
                  Call {contact.name.split(" ")[0]}
                </a>
              ) : (
                <Button variant="secondary" style={{ flex: 1 }} disabled>
                  No phone on file
                </Button>
              )}
            </div>
            <p className="muted">
              {location.address}, {location.city}.
              {contact &&
                ` ${contact.name}${contact.phone ? `, ${phoneLabel(contact.phone)}` : ""}.`}
              {location.accessNotes && ` ${location.accessNotes}`}
              {location.businessHours && ` Hours: ${location.businessHours}.`}
            </p>
            {job.instructions && (
              <div className="card stack gap-4">
                <span className="label">From the office</span>
                <p className="pre-line">{job.instructions}</p>
              </div>
            )}
          </div>
          <div className="columns__main">
            {handBack && booking?.status === "handed_back" && (
              <Notice>
                You handed this job back: {handBack.reasonLabel.toLowerCase()}.
                The office decides what happens next.
              </Notice>
            )}
            {booking ? (
              <JobSteps view={view} />
            ) : (
              <Notice>This job has no booking anymore.</Notice>
            )}
          </div>
          <div className="columns__side">
            {prices && (
              <div className="card stack gap-4">
                <span className="label">Price for the customer</span>
                {prices.lines.map((line, index) => (
                  <div className="spread" key={index}>
                    <span>
                      {line.quantity > 1 && `${line.quantity} x `}
                      {line.description}
                    </span>
                    <span>{money(line.quantity * line.unitPriceCents)}</span>
                  </div>
                ))}
                <div className="spread rule-top">
                  <b>Total, tax included</b>
                  <b>{money(prices.totalCents)}</b>
                </div>
              </div>
            )}
            <p className="muted" style={{ fontSize: 13 }}>
              About {number(job.estimatedGallons)} gal,{" "}
              {plural(job.durationMinutes, "minute")} planned.
              {job.poNumber && ` PO ${job.poNumber}.`}
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
