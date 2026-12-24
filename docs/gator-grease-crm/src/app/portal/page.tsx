import type { Metadata } from "next";
import { Button, Grid, Pill, TextButton } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Customer portal" };

/** Customer E. Portal. Sample content from the design: replace with data. */
export default function PortalPage() {
  return (
    <>
      <div className="spread">
        <h1>Your locations</h1>
        <Button>Request a service</Button>
      </div>
      <Grid min={240}>
        <div className="card stack">
          <div className="spread">
            <h2>Bayside Grill</h2>
            <Pill tone="green">On schedule</Pill>
          </div>
          <span className="muted">Naples. Cleaned every 3 months.</span>
          <span>
            Next visit: <b>23 Mar 2027</b>
          </span>
        </div>
        <div className="card stack">
          <div className="spread">
            <h2>Palm Diner</h2>
            <Pill tone="blue">Visit today</Pill>
          </div>
          <span className="muted">Lehigh Acres. Cleaned every month.</span>
          <span>
            Technician Luis, <b>10:30 AM</b>
          </span>
        </div>
        <div className="card stack">
          <div className="spread">
            <h2>Harbor Tacos</h2>
            <Pill tone="red">Overdue</Pill>
          </div>
          <span className="muted">Fort Myers. Cleaned every month.</span>
          <span>
            Due since <b>11 Dec 2026</b>
          </span>
        </div>
      </Grid>
      <Grid min={320}>
        <div className="card stack">
          <h2>To do</h2>
          <div className="spread">
            <span>Harbor Tacos cleaning is 12 days overdue</span>
            <Button variant="secondary">Choose a time</Button>
          </div>
          <div className="spread">
            <span>Invoice INV-0116, $395.00, due in 7 days</span>
            <Button href={routes.customer.pay(SAMPLE.invoiceId)}>
              Pay now
            </Button>
          </div>
        </div>
        <div className="card stack">
          <h2>Service history and documents</h2>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col" style={{ width: "20%" }}>
                    Date
                  </th>
                  <th scope="col" style={{ width: "26%" }}>
                    Location
                  </th>
                  <th scope="col" style={{ width: "16%" }}>
                    Gallons
                  </th>
                  <th scope="col" style={{ width: "38%" }}>
                    Documents
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>23 Dec 2026</td>
                  <td>Bayside Grill</td>
                  <td>335</td>
                  <td>
                    <Pill tone="amber">Report after payment</Pill>
                  </td>
                </tr>
                <tr>
                  <td>23 Nov 2026</td>
                  <td>Palm Diner</td>
                  <td>88</td>
                  <td>
                    <TextButton>Service report</TextButton>,{" "}
                    <TextButton>Manifest</TextButton>
                  </td>
                </tr>
                <tr>
                  <td>23 Oct 2026</td>
                  <td>Palm Diner</td>
                  <td>91</td>
                  <td>
                    <TextButton>Service report</TextButton>,{" "}
                    <TextButton>Manifest</TextButton>
                  </td>
                </tr>
                <tr>
                  <td>23 Sep 2026</td>
                  <td>Bayside Grill</td>
                  <td>320</td>
                  <td>
                    <TextButton>Service report</TextButton>,{" "}
                    <TextButton>Manifest</TextButton>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </Grid>
    </>
  );
}
