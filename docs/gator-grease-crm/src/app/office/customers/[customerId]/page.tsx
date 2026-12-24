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
  Tab,
  Tabs,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Coastal Kitchens LLC" };

type Props = PageProps<"/office/customers/[customerId]">;

export function generateStaticParams() {
  return [{ customerId: SAMPLE.customerId }];
}

/** Office 7. Customer and locations. */
export default function CustomerPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a customer shares one prefetch.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CustomerContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function CustomerContent({ params }: Pick<Props, "params">) {
  const { customerId } = await params;
  // The design shows one customer. Replace this check with a data fetch.
  if (customerId !== SAMPLE.customerId) notFound();

  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">
            <Link href={routes.office.customers}>Customers</Link> / Coastal
            Kitchens LLC
          </p>
          <h1>Coastal Kitchens LLC</h1>
        </div>
        <div className="row">
          <Button variant="secondary">Add location</Button>
          <Button href={routes.office.newJob}>New job</Button>
        </div>
      </div>
      <Tabs label="Customer sections">
        <Tab active>Overview</Tab>
        <Tab count={3}>Locations</Tab>
        <Tab href={routes.office.jobs} count={14}>
          Jobs
        </Tab>
        <Tab href={routes.office.invoices} count={12}>
          Invoices
        </Tab>
        <Tab href={routes.office.contracts} count={3}>
          Contracts
        </Tab>
        <Tab>Documents</Tab>
        <Tab href={routes.customer.portal} count={2}>
          Portal access
        </Tab>
      </Tabs>
      <Grid min={220}>
        <div className="card stack">
          <span className="label">Owner and billing</span>
          <p>
            <b>Maria Lopez</b>
            <br />
            billing@coastalkitchens.example
            <br />
            239-555-0142
          </p>
          <p className="muted">
            Terms: 7 days. One invoice per visit, sent to Maria. Service report
            released after payment.
          </p>
        </div>
        <div className="card stat">
          <span className="label">Unpaid invoices</span>
          <b>$395</b>
          <p className="muted">1 invoice, due in 7 days</p>
        </div>
        <div className="card stat">
          <span className="label">Contract value per year</span>
          <b>$6,260</b>
          <p className="muted">3 locations on contract</p>
        </div>
        <div className="card stat">
          <span className="label">Portal access</span>
          <b>2 logins</b>
          <p className="muted">
            <Link href={routes.customer.portal}>View as customer</Link>
          </p>
        </div>
      </Grid>
      <div
        className="card row"
        style={{ gap: "16px 28px", alignItems: "flex-start" }}
      >
        <div style={{ flex: "1 1 300px" }}>
          <span className="label">Documents go to</span>
          <br />
          <b>billing@coastalkitchens.example</b>
          <span className="subline">
            Invoices, reports and manifests for all 3 locations go to this one
            address. A location can add its own copy.
          </span>
        </div>
        <div style={{ flex: "1 1 300px" }}>
          <span className="label">Automatic payment</span>
          <br />
          <b>Off, no card saved</b>
          <span className="subline">
            The customer can save a card{" "}
            <Link href={routes.customer.pay(SAMPLE.invoiceId)}>
              when paying
            </Link>
            . A saved card is charged when a visit is completed.
          </span>
        </div>
      </div>
      <div className="card stack">
        <h2>Locations</h2>
        <div className="table-scroll">
          <table className="table" style={{ minWidth: 820 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: "24%" }}>
                  Location
                </th>
                <th scope="col" style={{ width: "20%" }}>
                  Traps
                </th>
                <th scope="col" style={{ width: "14%" }}>
                  Frequency
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  Contract price
                </th>
                <th scope="col" style={{ width: "15%" }}>
                  Next cleaning
                </th>
                <th scope="col" style={{ width: "15%" }}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  Bayside Grill
                  <br />
                  <span className="muted fw-regular">
                    812 Bay St, Naples, Collier County
                  </span>
                </th>
                <td>1 outside interceptor, 400 gal</td>
                <td>Every 3 months</td>
                <td>$395</td>
                <td>23 Mar 2027</td>
                <td>
                  <Pill tone="green">On schedule</Pill>
                </td>
              </tr>
              <tr>
                <th scope="row">
                  Palm Diner
                  <br />
                  <span className="muted fw-regular">
                    4410 Lee Blvd, Lehigh Acres, Lee County
                  </span>
                </th>
                <td>2 inside traps, 50 gal each</td>
                <td>Every month</td>
                <td>$170</td>
                <td>Today, 10:30 AM</td>
                <td>
                  <Pill tone="blue">In progress</Pill>
                </td>
              </tr>
              <tr>
                <th scope="row">
                  Harbor Tacos
                  <br />
                  <span className="muted fw-regular">
                    95 Dock Rd, Fort Myers, Lee County
                  </span>
                </th>
                <td>1 inside trap, 100 gal</td>
                <td>Every month</td>
                <td>$220</td>
                <td>12 days late</td>
                <td>
                  <Pill tone="red">Overdue</Pill>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <Grid min={300}>
        <div className="card stack">
          <h2>Palm Diner: site details</h2>
          <p>
            <span className="label">Onsite contact</span>
            <br />
            Ken Wu, kitchen manager, 239-555-0188
          </p>
          <p>
            <span className="label">Access</span>
            <br />
            Back door on the alley. Gate code 4471. Service before 11 AM only.
          </p>
          <p>
            <span className="label">Trap position</span>
            <br />
            Trap 1 under the dish sink. Trap 2 beside the mop sink.
          </p>
          <div className="row">
            <PictureSlot label="Trap 1 photo" width={120} />
            <PictureSlot label="Trap 2 photo" width={120} />
          </div>
        </div>
        <div className="card stack">
          <h2>Service history and documents</h2>
          <div className="spread">
            <span>23 Dec 2026, job 17</span>
            <Pill tone="blue">In progress</Pill>
          </div>
          <div className="spread">
            <span>23 Nov 2026, job 11, 88 gallons</span>
            <Link href={routes.office.manifest(SAMPLE.manifestId)}>
              Report and manifest
            </Link>
          </div>
          <div className="spread">
            <span>23 Oct 2026, job 6, 91 gallons</span>
            <Link href={routes.office.manifest(SAMPLE.manifestId)}>
              Report and manifest
            </Link>
          </div>
          <div className="spread">
            <span>Maintenance agreement, signed 1 Feb 2026</span>
            <Pill tone="amber">Renews in 40 days</Pill>
          </div>
        </div>
      </Grid>
    </>
  );
}
