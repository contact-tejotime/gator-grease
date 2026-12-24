import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PhotoDropZone } from "@/components/photos/PhotoDropZone";
import {
  Button,
  Grid,
  PageSkeleton,
  PictureSlot,
  Pill,
  Step,
  Tab,
  Tabs,
  TimelineItem,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Photos, job 17, Palm Diner" };

type Props = PageProps<"/office/jobs/[jobId]/photos">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Sample content from the design: replace with the photos of the job. */
const beforePhotos = [
  { label: "Photo 1", caption: "Trap 1, lid on", time: "10:33 AM" },
  { label: "Photo 2", caption: "Trap 2, lid on", time: "10:33 AM" },
  { label: "Photo 3", caption: "Floor by trap 1", time: "10:34 AM" },
];

/**
 * Office 4a. Job photos: the Photos tab of the job card.
 *
 * The header, the next step and the tabs repeat the job card (Office 4).
 * Move them into a layout for /office/jobs/[jobId] once both pages read the
 * same job.
 */
export default function JobPhotosPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobPhotosContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function JobPhotosContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">
            <Link href={routes.office.jobs}>Jobs</Link> / Job 17
          </p>
          <div className="row">
            <h1>Palm Diner, monthly cleaning</h1>
            <Pill tone="blue">In progress</Pill>
          </div>
          <p className="muted">
            Job 17, Coastal Kitchens LLC. 4410 Lee Blvd, Lehigh Acres, Lee
            County.
          </p>
        </div>
        <div className="row">
          <Button variant="secondary">Email</Button>
          <Button variant="secondary">Text</Button>
          <Button href={routes.office.contracts} variant="secondary">
            Recurrence
          </Button>
          <Button variant="secondary">More</Button>
        </div>
      </div>
      <div className="next-step">
        <div>
          <b className="text-md">
            Luis is on site. Service report is at question 14 of 23.
          </b>
          <br />
          <span className="muted">
            The invoice goes to the customer by itself when Luis completes the
            job.
          </span>
        </div>
        <Button href={routes.office.invoices}>Check the draft invoice</Button>
      </div>
      <div className="row">
        <Step state="done">From contract</Step>
        <Step state="done">Work order</Step>
        <Step state="done">Scheduled</Step>
        <Step state="current">In progress</Step>
        <Step>Completed</Step>
        <Step>Invoiced</Step>
        <Step>Paid</Step>
        <Step>Report sent</Step>
      </div>
      <Tabs label="Job sections">
        <Tab href={routes.office.job(jobId)}>Overview</Tab>
        <Tab href={routes.office.job(jobId)}>Billing</Tab>
        <Tab href={routes.tech.report(jobId)} count="14 of 23">
          Service report
        </Tab>
        <Tab href={routes.office.jobPhotos(jobId)} active count={3}>
          Photos
        </Tab>
        <Tab href={routes.office.job(jobId)} count={6}>
          Diary
        </Tab>
        <Tab href={routes.office.job(jobId)} count={2}>
          Documents
        </Tab>
      </Tabs>
      <div className="split">
        <div className="stack split__main">
          <div className="card card--flush">
            <div className="card__header">
              <h2>Before cleaning</h2>
              <span className="muted">
                Report question 5. Taken by Luis today, at the service address.
              </span>
            </div>
            <div className="card__body">
              <Grid min={170} gap={14}>
                {beforePhotos.map((photo) => (
                  <div key={photo.label} className="stack gap-6">
                    <PictureSlot label={photo.label} />
                    <div>
                      <b>{photo.caption}</b>
                      <span className="subline">{photo.time}</span>
                    </div>
                  </div>
                ))}
              </Grid>
              <div className="card stack gap-4 card--notice">
                <b>Damage noted before work started</b>
                <span>
                  Cracked floor tile left of trap 1, shown in photo 3. Recorded
                  by Luis at 10:34 AM, before the trap was opened.
                </span>
              </div>
            </div>
          </div>
          <div className="card card--flush">
            <div className="card__header">
              <h2>After cleaning</h2>
              <Pill tone="neutral">Not taken yet</Pill>
            </div>
            <div className="card__body">
              <p className="muted">
                Report question 15. Luis is at question 14, so these photos come
                next. He is asked about damage again.
              </p>
            </div>
          </div>
          <div className="card card--flush">
            <div className="card__header">
              <h2>Completed work area</h2>
              <Pill tone="neutral">Not taken yet</Pill>
            </div>
            <div className="card__body">
              <p className="muted">
                Report question 17. Shows the lids secured and the floor left
                clean.
              </p>
            </div>
          </div>
        </div>
        <div className="stack split__side">
          <div className="card stack">
            <h2>Add photos from the office</h2>
            <PhotoDropZone />
          </div>
          <div className="card stack">
            <h2>How photos are kept</h2>
            <TimelineItem>
              Saved with the time, the place and the technician&apos;s name.
            </TimelineItem>
            <TimelineItem>
              Made smaller on the phone, so they upload on a weak signal.
            </TimelineItem>
            <TimelineItem>
              Locked when the report is signed. The office can add photos, not
              replace them.
            </TimelineItem>
            <TimelineItem>
              Printed in the customer&apos;s service report, which is released
              after payment.
            </TimelineItem>
            <Button variant="secondary">Download all photos</Button>
          </div>
        </div>
      </div>
    </>
  );
}
