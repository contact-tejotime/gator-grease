import type { Metadata } from "next";
import Link from "next/link";
import {
  Button,
  CheckRow,
  Grid,
  Pill,
  Segmented,
  SegmentedOption,
  TimelineItem,
} from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "New job" };

/** Office 3. New job and quote. Sample content from the design: replace with data. */
export default function NewJobPage() {
  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">
            <Link href={routes.office.jobs}>Jobs</Link> / New job
          </p>
          <div className="row">
            <h1>New job</h1>
            <Pill tone="neutral">Draft</Pill>
          </div>
          <p className="muted">Job 18. Saved by itself while you type.</p>
        </div>
        <div className="row">
          <Button href={routes.office.jobs} variant="secondary">
            Cancel
          </Button>
          <Button href={routes.office.dispatch} variant="secondary">
            Skip quote and book
          </Button>
          <Button href={routes.customer.quote(SAMPLE.quoteJobId)}>
            Send quote to customer
          </Button>
        </div>
      </div>
      <div className="split">
        <div className="stack split__main">
          <div className="card stack">
            <div className="spread">
              <h2>1. Customer and location</h2>
              <Pill tone="blue">New customer</Pill>
            </div>
            <Grid min={200} gap={12}>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj1">
                  Customer
                </label>
                <input className="field" id="nj1" defaultValue="Ocean Wok" />
              </div>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj2">
                  Contact
                </label>
                <input className="field" id="nj2" defaultValue="Lin Chen" />
              </div>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj3">
                  Mobile
                </label>
                <input className="field" id="nj3" defaultValue="239-555-0164" />
              </div>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj4">
                  Email
                </label>
                <input
                  className="field"
                  id="nj4"
                  defaultValue="lin@oceanwok.example"
                />
              </div>
            </Grid>
            <Grid min={200} gap={12}>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj5">
                  Service address
                </label>
                <input
                  className="field"
                  id="nj5"
                  defaultValue="118 Canal St, Fort Myers"
                />
              </div>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj6">
                  County, printed on the manifest
                </label>
                <input className="field" id="nj6" defaultValue="Lee" />
              </div>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj7">
                  Traps, estimate the size if not known
                </label>
                <input
                  className="field"
                  id="nj7"
                  defaultValue="1 inside trap, 100 gallons"
                />
              </div>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj8">
                  Access notes
                </label>
                <input
                  className="field"
                  id="nj8"
                  defaultValue="Side door. Mornings before 11 AM."
                />
              </div>
            </Grid>
          </div>
          <div className="card stack">
            <h2>2. Work</h2>
            <Grid min={200} gap={12}>
              <div className="stack gap-4">
                <label className="label" htmlFor="njt">
                  Job template
                </label>
                <select className="field" id="njt">
                  <option>Commercial grease trap cleaning</option>
                  <option>Emergency backup</option>
                  <option>Site survey</option>
                </select>
              </div>
              <div className="stack gap-4">
                <label className="label" htmlFor="nj9">
                  Description
                </label>
                <input
                  className="field"
                  id="nj9"
                  defaultValue="Monthly cleaning of 1 inside trap"
                />
              </div>
            </Grid>
            <p className="muted">
              The template adds the 23-question service report, the technician
              instructions and the grease waste manifest.
            </p>
            <div className="stack gap-6">
              <span className="label">Job category</span>
              <Segmented
                label="Job category"
                style={{ alignSelf: "flex-start" }}
              >
                <SegmentedOption active>Standard</SegmentedOption>
                <SegmentedOption>After hours</SegmentedOption>
                <SegmentedOption>Emergency</SegmentedOption>
              </Segmented>
              <span className="muted">
                After hours and emergency add $100.00 to the price.
              </span>
            </div>
            <div className="stack gap-6">
              <span className="label">How often</span>
              <Segmented label="How often" style={{ alignSelf: "flex-start" }}>
                <SegmentedOption>One time</SegmentedOption>
                <SegmentedOption active>Every month</SegmentedOption>
                <SegmentedOption>Every 2 months</SegmentedOption>
                <SegmentedOption>Every 3 months</SegmentedOption>
              </Segmented>
              <span className="muted">
                After the first visit a contract books the next visits by
                itself, with no new quote.
              </span>
            </div>
          </div>
          <div className="card card--flush">
            <div className="card__header">
              <h2>3. Price</h2>
              <span className="muted">
                Picked from the price list by trap size
              </span>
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
                    <td className="num">$220.00</td>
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
                    <td>Total each visit</td>
                    <td>
                      <br />
                    </td>
                    <td>
                      <br />
                    </td>
                    <td className="num">$220.00</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="card__footer">
              <div className="row">
                <Button href={routes.office.settings} variant="secondary">
                  Add item from price list
                </Button>
                <Button variant="quiet">Add discount</Button>
              </div>
              <span className="muted">Terms: 7 days</span>
            </div>
          </div>
        </div>
        <div className="stack split__side">
          <div className="card stack">
            <h2>Send as</h2>
            <CheckRow radio selected>
              <span>
                <b>Quote</b>
                <span className="subline">
                  Customer accepts online by typing their name
                </span>
              </span>
            </CheckRow>
            <CheckRow checked={false} radio>
              <span>
                <b>Work order</b>
                <span className="subline">No quote needed, book it now</span>
              </span>
            </CheckRow>
            <span className="label">Send by</span>
            <div className="row">
              <CheckRow style={{ flex: "1 1 100px" }}>
                <span>Email</span>
              </CheckRow>
              <CheckRow style={{ flex: "1 1 100px" }}>
                <span>Text</span>
              </CheckRow>
            </div>
          </div>
          <div className="card stack">
            <h2>What happens next</h2>
            <TimelineItem>
              <b>Customer accepts the quote</b>
              <span className="subline">
                On their phone, from the email or text link
              </span>
            </TimelineItem>
            <TimelineItem>
              <b>Job becomes a work order</b>
              <span className="subline">
                It shows under To schedule on the dispatch board
              </span>
            </TimelineItem>
            <TimelineItem>
              <b>Technician does the visit</b>
              <span className="subline">
                Service report, gallons on the truck load, manifest
              </span>
            </TimelineItem>
            <TimelineItem>
              <b>Invoice, then report</b>
              <span className="subline">
                The report is released when the invoice is paid in full
              </span>
            </TimelineItem>
          </div>
          <div className="card stack">
            <div className="spread">
              <h2>Job profit, estimate</h2>
              <Pill tone="green">75%</Pill>
            </div>
            <div className="spread">
              <span>Invoice</span>
              <b>$220.00</b>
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
              <span className="muted">Disposal, about 100 gallons</span>
              <span>-$18.00</span>
            </div>
            <div className="spread rule-top">
              <b>Gross profit</b>
              <b>$165.00</b>
            </div>
            <p className="muted">Owner and office only.</p>
          </div>
        </div>
      </div>
    </>
  );
}
