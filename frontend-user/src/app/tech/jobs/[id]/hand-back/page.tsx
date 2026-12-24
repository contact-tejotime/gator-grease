import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { HandBackForm } from "@/components/tech/HandBackForm";
import { Notice } from "@/components/ui";
import { apiGet, requireRole } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { routes } from "@/lib/routes";
import { techPath, type TechJob } from "@/lib/scheduling";

export const metadata: Metadata = { title: "Cannot do this job" };

type Props = PageProps<"/tech/jobs/[id]/hand-back">;

/** Technician 1a. Cannot do a job. */
export default function TechHandBackPage({ params }: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <HandBackContent params={params} />
    </Suspense>
  );
}

async function HandBackContent({ params }: Pick<Props, "params">) {
  await requireRole("technician");
  const { id } = await params;
  const view = await apiGet<TechJob>(techPath(id));
  const { booking, location } = view;
  const canHandBack =
    booking?.status === "scheduled" || booking?.status === "on_my_way";
  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.job(id)}>Back to the job</Link>
        <h1>Cannot do this job</h1>
        <span className="muted">
          {location.name}
          {booking && `. ${dateTime(booking.startsAt, view.timeZone)}`}.
        </span>
      </header>
      {canHandBack ? (
        <HandBackForm jobId={id} />
      ) : (
        <main className="mobile__body">
          <Notice>
            {booking?.status === "handed_back"
              ? "You handed this job back already. The office decides what happens next."
              : "This job is already started, so it cannot be handed back. Call the office."}
          </Notice>
        </main>
      )}
    </>
  );
}
