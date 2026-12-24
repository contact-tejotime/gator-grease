import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HandBackDecision } from "@/components/dispatch/HandBackDecision";
import { Notice, PageHead, PageSkeleton } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { dateTime, number } from "@/lib/format";
import { durationLabel } from "@/lib/jobs";
import { routes } from "@/lib/routes";
import type { Board, HandBackView } from "@/lib/scheduling";

export const metadata: Metadata = { title: "Handed back" };

type Props = PageProps<"/dispatch/handed-back/[jobId]">;

/** Office 4a. A technician handed a job back: another time, or another technician. */
export default function HandedBackPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HandedBack {...props} />
    </Suspense>
  );
}

async function HandedBack({ params }: Props) {
  const { jobId } = await params;
  const [view, board] = await Promise.all([
    apiGet<HandBackView>(`/hand-backs/${encodeURIComponent(jobId)}`),
    apiGet<Board>("/dispatch"),
  ]);
  const { job, booking, handBack } = view;
  return (
    <>
      <PageHead
        title={`${handBack.technician} cannot do job ${job.number}`}
        trail={[{ label: "Dispatch", href: routes.dispatch }]}
        detail={
          <>
            <Link href={routes.job(job.id)}>
              {job.location}, {job.description}
            </Link>
            . {job.address}, {job.city}.{" "}
            {booking &&
              `Was booked for ${dateTime(booking.startsAt, board.timeZone)}. `}
            {durationLabel(job.durationMinutes)}, about{" "}
            {number(job.estimatedGallons)} gal.
          </>
        }
      />
      <Notice>
        <b>{handBack.reasonLabel}.</b>
        {handBack.note && ` “${handBack.note}”`} Told at{" "}
        {dateTime(handBack.at, board.timeZone)}. The customer has not heard yet:
        they get the new time when you decide.
      </Notice>
      <HandBackDecision view={view} board={board} />
    </>
  );
}
