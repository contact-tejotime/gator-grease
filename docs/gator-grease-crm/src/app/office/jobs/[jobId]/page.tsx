import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  Avatar,
  Button,
  PageSkeleton,
  Pill,
  Step,
  Tab,
  Tabs,
  TimelineItem,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Job 17, Palm Diner" };

type Props = PageProps<"/office/jobs/[jobId]">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Office 4. Job card. */
export default function JobPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function JobContent({ params }: Pick<Props, "params">) {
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
        <Tab active>Overview</Tab>
        <Tab>Billing</Tab>
        <Tab href={routes.tech.report(jobId)} count="14 of 23">
          Service report
        </Tab>
        <Tab href={routes.office.jobPhotos(jobId)} count={3}>
          Photos
        </Tab>
        <Tab count={6}>Diary</Tab>
        <Tab count={2}>Documents</Tab>
      </Tabs>
      <div className="split">
        <div className="stack split__main">
          <div className="card card--flush">
            <div className="card__header">
              <h2>What this job must produce</h2>
              <span className="muted">
                Template: Commercial grease trap cleaning
              </span>
            </div>
            <div className="list-row list-row--compact">
              <div style={{ flex: "1 1 170px" }}>
                <b>Service report</b>
                <span className="subline">
                  Checklist, measurements, before and after photos, 2 signatures
                </span>
              </div>
              <Pill tone="blue">14 of 23</Pill>
            </div>
            <div className="list-row list-row--compact">
              <div style={{ flex: "1 1 170px" }}>
                <b>Truck load L-0042</b>
                <span className="subline">
                  Gallons are added to Truck 1 when the report is signed
                </span>
              </div>
              <Pill tone="neutral">Waiting</Pill>
            </div>
            <div className="list-row list-row--compact">
              <div style={{ flex: "1 1 170px" }}>
                <b>Grease waste manifest</b>
                <span className="subline">
                  Signed copy stays with the restaurant today
                </span>
              </div>
              <Pill tone="neutral">Waiting</Pill>
            </div>
            <div className="list-row list-row--compact">
              <div style={{ flex: "1 1 170px" }}>
                <b>Invoice</b>
                <span className="subline">Built from the contract price</span>
              </div>
              <Pill tone="neutral">Draft</Pill>
            </div>
            <div className="list-row list-row--compact">
              <div style={{ flex: "1 1 170px" }}>
                <b>Report to customer</b>
                <span className="subline">
                  Emailed by itself when the invoice is paid in full
                </span>
              </div>
              <Pill tone="amber">Held</Pill>
            </div>
          </div>
          <div className="card card--flush">
            <div className="card__header">
              <h2>Billing</h2>
              <Pill tone="green">Contract price</Pill>
            </div>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "52%" }}>
                      Item
                    </th>
                    <th scope="col" style={{ width: "14%" }}>
                      Qty
                    </th>
                    <th className="num" scope="col" style={{ width: "17%" }}>
                      Price
                    </th>
                    <th className="num" scope="col" style={{ width: "17%" }}>
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Trap cleaning, 51 to 100 gallons</td>
                    <td>1</td>
                    <td className="num">$220.00</td>
                    <td className="num">$220.00</td>
                  </tr>
                  <tr>
                    <td>Loyalty discount</td>
                    <td>1</td>
                    <td className="num">-$50.00</td>
                    <td className="num">-$50.00</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <td>Subtotal</td>
                    <td>
                      <br />
                    </td>
                    <td>
                      <br />
                    </td>
                    <td className="num">$170.00</td>
                  </tr>
                  <tr>
                    <td>Tax</td>
                    <td>
                      <br />
                    </td>
                    <td>
                      <br />
                    </td>
                    <td className="num">$0.00</td>
                  </tr>
                  <tr>
                    <td>Total</td>
                    <td>
                      <br />
                    </td>
                    <td>
                      <br />
                    </td>
                    <td className="num">$170.00</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="card__footer">
              <Button href={routes.office.settings} variant="secondary">
                Add item from price list
              </Button>
              <span className="muted">
                Agreement signed by Maria Lopez. Purchase order PO-2291.
              </span>
            </div>
          </div>
          <div className="card stack">
            <h2>Instructions for the technician</h2>
            <p>
              Complete the service report on site: cleaning, measurements,
              photos and signatures. Give the customer the signed manifest copy.
              Log gallons on the truck load.
            </p>
            <p className="muted">
              Back door on the alley. Gate code 4471. Service before 11 AM only.
            </p>
          </div>
        </div>
        <div className="stack split__side">
          <div className="card stack">
            <h2>Booking</h2>
            <div className="row">
              <Avatar>LR</Avatar>
              <div style={{ flex: "1 1 120px" }}>
                <b>Luis, Truck 1</b>
                <span className="subline">Today, 10:30 to 11:30 AM</span>
              </div>
            </div>
            <div className="row">
              <Button href={routes.office.dispatch} variant="secondary">
                Reschedule
              </Button>
              <Button href={routes.office.dispatch} variant="quiet">
                Cancel booking
              </Button>
            </div>
          </div>
          <div className="card stack">
            <h2>Site contact</h2>
            <div className="row">
              <Avatar tone="amber">KW</Avatar>
              <div style={{ flex: "1 1 120px" }}>
                <b>Ken Wu</b>
                <span className="subline">Kitchen manager, 239-555-0188</span>
              </div>
            </div>
            <p className="muted">
              Billing goes to Maria Lopez at{" "}
              <Link href={routes.office.customer(SAMPLE.customerId)}>
                Coastal Kitchens LLC
              </Link>
              .
            </p>
          </div>
          <div className="card stack">
            <div className="spread">
              <h2>Job profit, estimate</h2>
              <Pill tone="green">68%</Pill>
            </div>
            <div className="spread">
              <span>Invoice</span>
              <b>$170.00</b>
            </div>
            <div className="spread">
              <span className="muted">Labor, 1 hour</span>
              <span>-$28.00</span>
            </div>
            <div className="spread">
              <span className="muted">Fuel</span>
              <span>-$9.00</span>
            </div>
            <div className="spread">
              <span className="muted">Disposal, 96 gallons</span>
              <span>-$17.28</span>
            </div>
            <div className="spread rule-top">
              <b>Gross profit</b>
              <b>$115.72</b>
            </div>
            <p className="muted">
              Owner and office only. Rates are in{" "}
              <Link href={routes.office.settings}>Settings</Link>.
            </p>
          </div>
          <div className="card stack">
            <h2>Latest in the diary</h2>
            <TimelineItem>
              <span className="label">Today 10:34 AM, Luis</span>
              <br />
              Started job.{" "}
              <Link href={routes.office.jobPhotos(jobId)}>
                3 before photos
              </Link>{" "}
              added, damage noted.
            </TimelineItem>
            <TimelineItem>
              <span className="label">Today 10:12 AM, Luis</span>
              <br />
              On my way. Text with the{" "}
              <Link href={routes.customer.track(jobId)}>
                live tracking link
              </Link>{" "}
              sent to Ken Wu.
            </TimelineItem>
            <TimelineItem>
              <span className="label">21 Dec 4:02 PM, office</span>
              <br />
              Booked with Luis and Truck 1. Reminder sent.
            </TimelineItem>
            <TimelineItem>
              <span className="label">21 Dec 3:40 PM, system</span>
              <br />
              Created from the monthly contract as a work order.
            </TimelineItem>
            <label className="label" htmlFor="note">
              Add a note
            </label>
            <input
              className="field"
              id="note"
              placeholder="Type a note for the diary"
            />
          </div>
        </div>
      </div>
    </>
  );
}
