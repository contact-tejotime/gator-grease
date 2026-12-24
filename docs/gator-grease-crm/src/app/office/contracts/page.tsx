import type { Metadata } from "next";
import {
  Button,
  Grid,
  Pill,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Contracts" };

/** Office 8. Contracts and recurring jobs. Sample content from the design: replace with data. */
export default function ContractsPage() {
  return (
    <>
      <div className="spread">
        <div>
          <h1>Contracts and recurring jobs</h1>
          <p className="muted">
            Each contract creates its upcoming visits by itself
          </p>
        </div>
        <Button>New recurring job</Button>
      </div>
      <Grid min={170}>
        <div className="card stat">
          <span className="label">Recurring value per year</span>
          <b>$109,000</b>
        </div>
        <div className="card stat">
          <span className="label">Renewals in 60 days</span>
          <b>6</b>
        </div>
        <div className="card stat">
          <span className="label">Missed services</span>
          <b>3</b>
        </div>
        <div className="card stat">
          <span className="label">Cancellation requests</span>
          <b>1</b>
        </div>
      </Grid>
      <Grid min={320}>
        <div className="card stack span-2">
          <h2>Maintenance contracts</h2>
          <div className="table-scroll">
            <table className="table" style={{ minWidth: 560 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "26%" }}>
                    Location
                  </th>
                  <th scope="col" style={{ width: "16%" }}>
                    Frequency
                  </th>
                  <th className="num" scope="col" style={{ width: "12%" }}>
                    Price
                  </th>
                  <th scope="col" style={{ width: "16%" }}>
                    Next visit
                  </th>
                  <th scope="col" style={{ width: "14%" }}>
                    Renews
                  </th>
                  <th scope="col" style={{ width: "16%" }}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Bayside Grill</td>
                  <td>Every 3 months</td>
                  <td className="num">$395</td>
                  <td>23 Mar 2027</td>
                  <td>1 Oct 2027</td>
                  <td>
                    <Pill tone="green">Active, signed</Pill>
                  </td>
                </tr>
                <tr>
                  <td>Palm Diner</td>
                  <td>Every month</td>
                  <td className="num">$170</td>
                  <td>23 Jan 2027</td>
                  <td>1 Feb 2027</td>
                  <td>
                    <Pill tone="amber">Renews in 40 days</Pill>
                  </td>
                </tr>
                <tr>
                  <td>Harbor Tacos</td>
                  <td>Every month</td>
                  <td className="num">$220</td>
                  <td>12 days late</td>
                  <td>1 Jun 2027</td>
                  <td>
                    <Pill tone="red">Missed service</Pill>
                  </td>
                </tr>
                <tr>
                  <td>Reef Sushi</td>
                  <td>Every 2 weeks</td>
                  <td className="num">$175</td>
                  <td>24 Dec 2026</td>
                  <td>15 Jan 2027</td>
                  <td>
                    <Pill tone="amber">Price increase due</Pill>
                  </td>
                </tr>
                <tr>
                  <td>Lakeside Deli</td>
                  <td>Every month</td>
                  <td className="num">$270</td>
                  <td>4 Jan 2027</td>
                  <td>1 Mar 2027</td>
                  <td>
                    <Pill tone="red">Asked to cancel</Pill>
                  </td>
                </tr>
                <tr>
                  <td>Sunrise Cafe</td>
                  <td>Every 2 months</td>
                  <td className="num">$320</td>
                  <td>14 Feb 2027</td>
                  <td>1 Aug 2027</td>
                  <td>
                    <Pill tone="neutral">Not signed yet</Pill>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted">
            Yearly price increase: 4% at renewal, set per contract.
          </p>
          <div
            className="row rule-top rule-top--soft"
            style={{ justifyContent: "space-between" }}
          >
            <div style={{ flex: "1 1 300px" }}>
              <b>11 visits are due in the next 14 days</b>
              <span className="subline">
                Fort Myers 4, Naples 3, Lehigh Acres 2, Cape Coral 2. Book each
                area as one trip.
              </span>
            </div>
            <Button href={routes.office.dispatch} variant="secondary">
              Book on the board
            </Button>
          </div>
        </div>
        <div className="card stack">
          <h2>New recurring job</h2>
          <label className="label" htmlFor="rc">
            Customer and location
          </label>
          <input
            className="field"
            id="rc"
            defaultValue="Coastal Kitchens, Bayside Grill"
          />
          <label className="label" htmlFor="rt">
            Job template
          </label>
          <select className="field" id="rt">
            <option>Commercial grease trap cleaning</option>
          </select>
          <div className="stack gap-6">
            <span className="label">Booking each visit</span>
            <Segmented label="Booking each visit" block>
              <SegmentedOption>Fixed date</SegmentedOption>
              <SegmentedOption active>Flexible, when due</SegmentedOption>
            </Segmented>
            <span className="muted">
              About every 3 months. The visit shows as due 14 days ahead and the
              office picks the day.
            </span>
          </div>
          <Grid columns={2} gap={10}>
            <div className="stack gap-4">
              <label className="label" htmlFor="r1">
                Preferred time
              </label>
              <input className="field" id="r1" defaultValue="8:00 AM" />
            </div>
            <div className="stack gap-4">
              <label className="label" htmlFor="r2">
                Duration
              </label>
              <input className="field" id="r2" defaultValue="1.5 hours" />
            </div>
            <div className="stack gap-4">
              <label className="label" htmlFor="r3">
                Technician
              </label>
              <input className="field" id="r3" defaultValue="Luis" />
            </div>
            <div className="stack gap-4">
              <label className="label" htmlFor="r4">
                Start date
              </label>
              <input className="field" id="r4" defaultValue="23 Mar 2027" />
            </div>
            <div className="stack gap-4">
              <label className="label" htmlFor="r5">
                Repeats
              </label>
              <select className="field" id="r5">
                <option>Every 3 months</option>
                <option>Every week</option>
                <option>Every 2 weeks</option>
                <option>Every month</option>
                <option>Every 2 months</option>
              </select>
            </div>
            <div className="stack gap-4">
              <label className="label" htmlFor="r6">
                Ends
              </label>
              <input className="field" id="r6" defaultValue="Never" />
            </div>
          </Grid>
          <p>
            <span className="label">Due about</span>
            <br />
            23 Mar 2027, 23 Jun 2027, 23 Sep 2027
          </p>
          <p className="muted">
            March 2027 has 38 visits booked so far, 9 of them in Naples.
          </p>
          <Button href={routes.office.dispatch}>
            Save and show on the board
          </Button>
        </div>
      </Grid>
    </>
  );
}
