import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  Button,
  Grid,
  PageSkeleton,
  PictureSlot,
  Pill,
  Step,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Manifest M-1024" };

type Props = PageProps<"/office/manifests/[manifestId]">;

export function generateStaticParams() {
  return [{ manifestId: SAMPLE.manifestId }];
}

/** Office 11. Manifest and service report. */
export default function ManifestPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a manifest shares one prefetch.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ManifestContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function ManifestContent({ params }: Pick<Props, "params">) {
  const { manifestId } = await params;
  // The design shows one manifest. Replace this check with a data fetch.
  if (manifestId !== SAMPLE.manifestId) notFound();

  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">
            <Link href={routes.office.loads}>Truck loads</Link> / Manifest
            M-1024
          </p>
          <h1>Grease waste manifest M-1024</h1>
          <p className="muted">
            Filled in from the company, the job, the service report and the
            disposal report
          </p>
        </div>
        <div className="row">
          <Button variant="secondary">Download PDF</Button>
          <Button href={routes.office.loads}>
            Send to restaurant and county
          </Button>
        </div>
      </div>
      <div className="row">
        <Step state="done">A. Hauler</Step>
        <Step state="done">B. Originator signed on site</Step>
        <Step state="done">C. Disposal facility signed</Step>
        <Step state="current">Send within 30 days: 9 days left</Step>
        <Step>Keep on file 1 year</Step>
      </div>
      <Grid min={300}>
        <div className="card stack">
          <h2>A. Hauler</h2>
          <Grid columns={2}>
            <p>
              <span className="label">Company</span>
              <br />
              Gator Grease
            </p>
            <p>
              <span className="label">License number</span>
              <br />
              [HAULER LICENSE NUMBER]
            </p>
            <p>
              <span className="label">Driver</span>
              <br />
              Luis Ramos
            </p>
            <p>
              <span className="label">Date of removal</span>
              <br />2 Dec 2026
            </p>
            <p>
              <span className="label">Truck capacity</span>
              <br />
              1,000 gallons
            </p>
            <p>
              <span className="label">Tank 1</span>
              <br />
              180 gallons
            </p>
          </Grid>
          <p className="muted">
            Company details and truck capacity print by themselves. Only the
            driver and the tank gallons change.
          </p>
        </div>
        <div className="card stack">
          <h2>B. Originator</h2>
          <Grid columns={2}>
            <p>
              <span className="label">Restaurant</span>
              <br />
              Lakeside Deli
            </p>
            <p>
              <span className="label">County</span>
              <br />
              Lee
            </p>
            <p>
              <span className="label">During business hours</span>
              <br />
              Yes
            </p>
            <p>
              <span className="label">Receptacle</span>
              <br />
              Grease trap, inside
            </p>
            <p>
              <span className="label">Trap condition</span>
              <br />
              Good, lid intact
            </p>
            <p>
              <span className="label">Removed</span>
              <br />
              Trap 1: 110 gal
              <br />
              Trap 2: 70 gal
            </p>
          </Grid>
          <div className="row">
            <Pill tone="green">Hauler signed</Pill>
            <Pill tone="green">Restaurant signed, copy left on site</Pill>
          </div>
        </div>
        <div className="card stack">
          <h2>C. Disposal facility</h2>
          <Grid columns={2}>
            <p>
              <span className="label">Facility</span>
              <br />
              [FACILITY NAME]
            </p>
            <p>
              <span className="label">Date of disposal</span>
              <br />4 Dec 2026
            </p>
            <p>
              <span className="label">Total received</span>
              <br />
              960 gallons, load L-0040
            </p>
            <p>
              <span className="label">Permitted</span>
              <br />
              Yes
            </p>
            <p>
              <span className="label">Ticket number</span>
              <br />
              T-55790
            </p>
            <p>
              <span className="label">Signatures</span>
              <br />
              Hauler and operator
            </p>
          </Grid>
          <p className="muted">
            Comes from the{" "}
            <Link href={routes.office.loads}>disposal report</Link> for the
            truckload.
          </p>
        </div>
      </Grid>
      <div className="card stack">
        <div className="spread">
          <h2>Service report for the customer, job 12</h2>
          <Pill tone="green">Paid, emailed 5 Dec</Pill>
        </div>
        <Grid min={200}>
          <div className="stack gap-6">
            <p>
              <span className="label">Pickup details</span>
              <br />
              Lakeside Deli, 2 Dec 2026, technician Luis Ramos
            </p>
            <p>
              <span className="label">Measurements</span>
              <br />
              180 gallons removed. Gray water 130, FOG 50. Grease 2 in, sludge 1
              in.
            </p>
            <p>
              <span className="label">Result</span>
              <br />
              Completed without exceptions
            </p>
          </div>
          <div className="row">
            <PictureSlot label="Before" width={120} />
            <PictureSlot label="After" width={120} />
            <PictureSlot label="Work area" width={120} />
          </div>
        </Grid>
        <p className="muted">
          The branded PDF carries the company logo and details, the photos and
          both signatures. The manifest is a separate document and never waits
          for payment. Its PDF follows the official state form line for line.
        </p>
      </div>
    </>
  );
}
