import type { Metadata } from "next";
import Link from "next/link";
import { Button, Grid, PictureSlot, Pill, ProgressBar } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Truck loads" };

/** Office 10. Truck loads and disposal. Sample content from the design: replace with data. */
export default function TruckLoadsPage() {
  return (
    <>
      <div className="spread">
        <div>
          <h1>Truck loads and disposal</h1>
          <p className="muted">
            Gallons collected, gallons disposed and manifests
          </p>
        </div>
        <Button>Open new load</Button>
      </div>
      <Grid min={320}>
        <div className="card stack">
          <div className="spread">
            <h2>Load L-0042, Truck 1</h2>
            <Pill tone="blue">Open</Pill>
          </div>
          <ProgressBar value={64} />
          <p>
            <b>640 of 1,000 gallons.</b> 360 gallons of room left.
          </p>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col" style={{ width: "16%" }}>
                    Job
                  </th>
                  <th scope="col" style={{ width: "40%" }}>
                    Location
                  </th>
                  <th scope="col" style={{ width: "24%" }}>
                    Manifest
                  </th>
                  <th className="num" scope="col" style={{ width: "20%" }}>
                    Gallons
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>14</td>
                  <td>Sunrise Cafe</td>
                  <td>M-1031</td>
                  <td className="num">210</td>
                </tr>
                <tr>
                  <td>15</td>
                  <td>Mango Bar</td>
                  <td>M-1032</td>
                  <td className="num">95</td>
                </tr>
                <tr>
                  <td>16</td>
                  <td>Bayside Grill</td>
                  <td>M-1033</td>
                  <td className="num">335</td>
                </tr>
                <tr>
                  <td>17</td>
                  <td>Palm Diner</td>
                  <td>In progress</td>
                  <td className="num">0</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td>
                    <br />
                  </td>
                  <td>
                    <br />
                  </td>
                  <td className="num">640</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        <div className="card stack">
          <div className="spread">
            <h2>Disposal report: Load L-0041</h2>
            <Pill tone="amber">Difference found</Pill>
          </div>
          <Grid columns={2}>
            <p>
              <span className="label">Disposal facility</span>
              <br />
              [FACILITY NAME]
            </p>
            <p>
              <span className="label">Date of disposal</span>
              <br />
              18 Dec 2026
            </p>
            <p>
              <span className="label">Gallons collected</span>
              <br />
              980
            </p>
            <p>
              <span className="label">Gallons received</span>
              <br />
              940
            </p>
            <p>
              <span className="label">Ticket number</span>
              <br />
              T-55871
            </p>
            <p>
              <span className="label">Facility permitted</span>
              <br />
              Yes
            </p>
            <p>
              <span className="label">Taken by</span>
              <br />
              Luis Ramos, Truck 1
            </p>
            <p>
              <span className="label">Facility operator</span>
              <br />
              [OPERATOR NAME]
            </p>
          </Grid>
          <div className="row">
            <PictureSlot label="Ticket photo" width={140} />
            <p style={{ flex: "1 1 160px" }}>
              Signed by the hauler and the facility operator. 40 gallons less
              than collected: add a note before closing.
            </p>
          </div>
          <Button>Review and close load</Button>
        </div>
      </Grid>
      <div className="card stack">
        <div className="spread">
          <h2>Grease waste manifests</h2>
          <p className="muted">
            Send the completed manifest to the restaurant and the county within
            30 days
          </p>
        </div>
        <div className="table-scroll">
          <table className="table" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: "12%" }}>
                  Manifest
                </th>
                <th scope="col" style={{ width: "22%" }}>
                  Restaurant
                </th>
                <th scope="col" style={{ width: "14%" }}>
                  County
                </th>
                <th scope="col" style={{ width: "14%" }}>
                  Removed
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  Load
                </th>
                <th scope="col" style={{ width: "14%" }}>
                  Disposal part
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  Deadline
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <Link href={routes.office.manifest(SAMPLE.manifestId)}>
                    M-1024
                  </Link>
                </td>
                <td>Lakeside Deli</td>
                <td>Lee</td>
                <td>2 Dec 2026</td>
                <td>L-0040</td>
                <td>
                  <Pill tone="green">Signed</Pill>
                </td>
                <td>
                  <Pill tone="amber">9 days left</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.manifest(SAMPLE.manifestId)}>
                    M-1028
                  </Link>
                </td>
                <td>Reef Sushi</td>
                <td>Collier</td>
                <td>11 Dec 2026</td>
                <td>L-0041</td>
                <td>
                  <Pill tone="green">Signed</Pill>
                </td>
                <td>
                  <Pill tone="neutral">18 days left</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.manifest(SAMPLE.manifestId)}>
                    M-1033
                  </Link>
                </td>
                <td>Bayside Grill</td>
                <td>Collier</td>
                <td>23 Dec 2026</td>
                <td>L-0042</td>
                <td>
                  <Pill tone="neutral">Waiting for disposal</Pill>
                </td>
                <td>
                  <Pill tone="neutral">30 days left</Pill>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="muted">
          The manifest is filled from the company, the job, the service report
          and the disposal report. Its deadline does not wait for payment.
        </p>
      </div>
    </>
  );
}
