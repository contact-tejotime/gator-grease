import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  Avatar,
  Button,
  CheckRow,
  PageSkeleton,
  Pill,
  ProgressBar,
  TimelineItem,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Job handed back" };

type Props = PageProps<"/office/dispatch/handed-back/[jobId]">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.handBackJobId }];
}

/** Office 5a. Job handed back. */
export default function HandedBackJobPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HandedBackJobContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function HandedBackJobContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.handBackJobId) notFound();

  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">
            <Link href={routes.office.dispatch}>Dispatch board</Link> / Job
            handed back
          </p>
          <div className="row">
            <h1>Gulf Pizza needs a new booking</h1>
            <Pill tone="amber">Handed back</Pill>
          </div>
          <p className="muted">
            Job 20, today 1:00 PM. 27 Shell Ave, Fort Myers. About 90 gallons.
          </p>
        </div>
        <div className="row">
          <Button href={routes.office.dispatch} variant="secondary">
            Open the board
          </Button>
        </div>
      </div>
      <div className="next-step">
        <div>
          <b className="text-md">
            Luis cannot do this job: truck or equipment problem.
          </b>
          <br />
          <span className="muted">
            His note, sent at 12:05 PM: Pump hose repair. Free from 2:30 PM.
          </span>
        </div>
        <Button>Call Luis</Button>
      </div>
      <div className="split">
        <div className="stack split__main">
          <div className="card stack">
            <div className="spread">
              <h2>Option 1. Reschedule the appointment</h2>
              <Pill tone="green">Suggested</Pill>
            </div>
            <p className="muted">
              Luis and Truck 1 keep the job. Only the time changes.
            </p>
            <CheckRow radio selected interactive>
              <span>
                <b>Today 2:30 PM</b>
                <br />
                <span className="muted">
                  Luis expects Truck 1 back on the road by 2:30 PM. It still has
                  room for the 90 gallons.
                </span>
              </span>
            </CheckRow>
            <CheckRow checked={false} radio interactive>
              <span>
                <b>Tomorrow, Thu 8:00 AM</b>
                <br />
                <span className="muted">
                  First job for Luis, before the disposal run.
                </span>
              </span>
            </CheckRow>
            <div className="row">
              <Button href={routes.office.dispatch}>
                Move to today 2:30 PM
              </Button>
              <Button href={routes.office.dispatch} variant="secondary">
                Pick another time
              </Button>
            </div>
          </div>
          <div className="card stack">
            <div className="spread">
              <h2>Option 2. Assign another technician</h2>
              <span className="muted">Nobody else is free at 1:00 PM</span>
            </div>
            <div className="row">
              <Avatar tone="blue">DP</Avatar>
              <div style={{ flex: "1 1 150px" }}>
                <b>Drashya, Truck 2</b>
                <span className="subline">
                  At Marina Cafe until 2:30 PM. Free then, in the slot kept for
                  the Tiki Hut emergency.
                </span>
              </div>
              <Pill tone="neutral">Free at 2:30 PM</Pill>
            </div>
            <div className="row rule-top rule-top--soft">
              <Avatar tone="dark">MC</Avatar>
              <div style={{ flex: "1 1 150px" }}>
                <b>Mitul</b>
                <span className="subline">Office and site surveys today.</span>
              </div>
              <Pill tone="neutral">No truck</Pill>
            </div>
            <div className="row">
              <Button href={routes.office.dispatch} variant="secondary">
                Give to Drashya at 2:30 PM
              </Button>
            </div>
          </div>
        </div>
        <div className="stack split__side">
          <div className="card stack">
            <h2>When you choose</h2>
            <TimelineItem>
              Gulf Pizza gets the new time by text and email.
            </TimelineItem>
            <TimelineItem>
              The board and the technician&apos;s list change at once.
            </TimelineItem>
            <TimelineItem>
              A new technician gets a text with the job.
            </TimelineItem>
            <TimelineItem>
              The diary keeps the reason Luis gave and what you chose.
            </TimelineItem>
          </div>
          <div className="card stack">
            <h2>Truck 1 today</h2>
            <ProgressBar value={83} />
            <span className="muted">
              826 of 1,000 gallons planned, Gulf Pizza included. A later time
              today changes nothing on the truck.
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
