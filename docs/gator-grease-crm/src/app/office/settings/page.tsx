import type { Metadata } from "next";
import {
  Button,
  CheckRow,
  Grid,
  PictureSlot,
  Pill,
  TextButton,
} from "@/components/ui";

export const metadata: Metadata = { title: "Settings" };

/** Office 13. Settings, staff and prices. Sample content from the design: replace with data. */
export default function SettingsPage() {
  return (
    <>
      <div className="spread">
        <div>
          <h1>Settings</h1>
          <p className="muted">
            Company, staff access, prices, trucks and cost rates
          </p>
        </div>
        <Button>Invite staff</Button>
      </div>
      <Grid min={320}>
        <div className="card stack">
          <h2>Company details</h2>
          <div className="row">
            <PictureSlot label="Logo" width={96} ratio="1 / 1" />
            <p style={{ flex: "1 1 180px" }}>
              <b>Gator Grease</b>
              <br />
              [COMPANY ADDRESS]
              <br />
              [PHONE], [EMAIL], [WEBSITE]
              <br />
              Hauler license [NUMBER]
            </p>
          </div>
          <p className="muted">
            Printed on every quote, invoice, service report and manifest.
          </p>
        </div>
        <div className="card stack">
          <h2>Invite staff</h2>
          <Grid columns={2} gap={10}>
            <div className="stack gap-4">
              <label className="label" htmlFor="s1">
                Name
              </label>
              <input className="field" id="s1" defaultValue="Jay" />
            </div>
            <div className="stack gap-4">
              <label className="label" htmlFor="s2">
                Mobile
              </label>
              <input className="field" id="s2" placeholder="Mobile number" />
            </div>
          </Grid>
          <label className="label" htmlFor="s3">
            Email
          </label>
          <input className="field" id="s3" placeholder="name@example.com" />
          <label className="label" htmlFor="s4">
            Portal
          </label>
          <select className="field" id="s4">
            <option>Technician</option>
            <option>Office</option>
            <option>Owner</option>
          </select>
          <p className="muted">Login details go out by email and text.</p>
        </div>
      </Grid>
      <Grid min={320}>
        <div className="card stack">
          <h2>Staff and portal access</h2>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col" style={{ width: "24%" }}>
                    Name
                  </th>
                  <th scope="col" style={{ width: "26%" }}>
                    Portal
                  </th>
                  <th scope="col" style={{ width: "24%" }}>
                    Status
                  </th>
                  <th scope="col" style={{ width: "26%" }}>
                    Access
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Mitul</td>
                  <td>Owner</td>
                  <td>
                    <Pill tone="green">Active</Pill>
                  </td>
                  <td>
                    <br />
                  </td>
                </tr>
                <tr>
                  <td>Drashya</td>
                  <td>Office and technician</td>
                  <td>
                    <Pill tone="green">Active</Pill>
                  </td>
                  <td>
                    <TextButton>Revoke</TextButton>
                  </td>
                </tr>
                <tr>
                  <td>Luis</td>
                  <td>Technician</td>
                  <td>
                    <Pill tone="green">Active</Pill>
                  </td>
                  <td>
                    <TextButton>Revoke</TextButton>
                  </td>
                </tr>
                <tr>
                  <td>Jay</td>
                  <td>Technician</td>
                  <td>
                    <Pill tone="amber">Invite sent</Pill>
                  </td>
                  <td>
                    <TextButton>Resend</TextButton>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted">
            Technicians see only their assigned jobs. Customers get their own
            portal login from the customer page.
          </p>
        </div>
        <div className="card stack">
          <h2>Price list</h2>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col" style={{ width: "22%" }}>
                    Code
                  </th>
                  <th scope="col" style={{ width: "50%" }}>
                    Item
                  </th>
                  <th className="num" scope="col" style={{ width: "28%" }}>
                    Price
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>50</td>
                  <td>25 to 50 gallons</td>
                  <td className="num">$175.00</td>
                </tr>
                <tr>
                  <td>100</td>
                  <td>51 to 100 gallons</td>
                  <td className="num">$220.00</td>
                </tr>
                <tr>
                  <td>200</td>
                  <td>101 to 200 gallons</td>
                  <td className="num">$270.00</td>
                </tr>
                <tr>
                  <td>300</td>
                  <td>201 to 300 gallons</td>
                  <td className="num">$320.00</td>
                </tr>
                <tr>
                  <td>400</td>
                  <td>301 to 400 gallons</td>
                  <td className="num">$395.00</td>
                </tr>
                <tr>
                  <td>1000</td>
                  <td>801 to 1,000 gallons</td>
                  <td className="num">$550.00</td>
                </tr>
                <tr>
                  <td>$50 Off</td>
                  <td>Loyalty discount</td>
                  <td className="num">-$50.00</td>
                </tr>
                <tr>
                  <td>Extra</td>
                  <td>After hours or emergency, extra charge</td>
                  <td className="num">$100.00</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </Grid>
      <Grid min={240}>
        <div className="card stack">
          <h2>Trucks and disposal</h2>
          <div className="spread">
            <span>Truck 1, tanks 1 to 4</span>
            <b>1,000 gal</b>
          </div>
          <div className="spread">
            <span>Truck 2, tanks 1 to 2</span>
            <b>600 gal</b>
          </div>
          <div className="spread">
            <span>Disposal facility</span>
            <b>[FACILITY NAME]</b>
          </div>
          <p className="muted">Saved once and printed on every manifest.</p>
        </div>
        <div className="card stack">
          <h2>Cost rates for job profit</h2>
          <div className="spread">
            <span>Technician labor</span>
            <b>$28 per hour</b>
          </div>
          <div className="spread">
            <span>Fuel</span>
            <b>$9 per job</b>
          </div>
          <div className="spread">
            <span>Disposal</span>
            <b>$0.18 per gallon</b>
          </div>
        </div>
      </Grid>
      <div className="card stack">
        <h2>Rules</h2>
        <Grid min={280} gap={10}>
          <CheckRow>
            <span>Hold service report until paid in full</span>
          </CheckRow>
          <CheckRow>
            <span>Remind customers by email and text before each visit</span>
          </CheckRow>
          <CheckRow>
            <span>Charge a saved card when a visit is completed</span>
          </CheckRow>
          <CheckRow>
            <span>Send the invoice as soon as a job is completed</span>
          </CheckRow>
          <CheckRow>
            <span>Text the technician when a job is booked or changed</span>
          </CheckRow>
          <CheckRow checked={false}>
            <span>Technician can see prices</span>
          </CheckRow>
        </Grid>
      </div>
    </>
  );
}
