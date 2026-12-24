import type { Metadata } from "next";
import Link from "next/link";
import { Avatar, Button, Chip, Icon, Pill, Tab, Tabs } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Jobs" };

/** Office 2. Jobs list. Sample content from the design: replace with data. */
export default function JobsPage() {
  return (
    <>
      <div className="spread">
        <div>
          <h1>Jobs</h1>
          <p className="muted">Every quote, visit and invoice in one list</p>
        </div>
        <div className="row">
          <Button variant="secondary">Export</Button>
          <Button href={routes.office.newJob}>
            <Icon name="plus" /> New job
          </Button>
        </div>
      </div>
      <Tabs label="Job views">
        <Tab active count={86}>
          All
        </Tab>
        <Tab count={3}>Quotes</Tab>
        <Tab count={2}>To schedule</Tab>
        <Tab count={11}>Scheduled</Tab>
        <Tab count={1}>In progress</Tab>
        <Tab count={4}>To invoice</Tab>
        <Tab count={9}>Unpaid</Tab>
        <Tab count={1}>Failed</Tab>
      </Tabs>
      <div className="row">
        <Chip>Date: last 30 days</Chip>
        <Chip>Technician: anyone</Chip>
        <Chip>County: any</Chip>
        <Chip>Report: any</Chip>
        <Button variant="quiet">Save this view</Button>
      </div>
      <div className="card card--flush">
        <div className="table-scroll">
          <table className="table" style={{ minWidth: 900 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: "6%" }}>
                  Job
                </th>
                <th scope="col" style={{ width: "20%" }}>
                  Customer
                </th>
                <th scope="col" style={{ width: "11%" }}>
                  Status
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  Visit
                </th>
                <th scope="col" style={{ width: "13%" }}>
                  Technician
                </th>
                <th className="num" scope="col" style={{ width: "8%" }}>
                  Gallons
                </th>
                <th className="num" scope="col" style={{ width: "9%" }}>
                  Total
                </th>
                <th scope="col" style={{ width: "10%" }}>
                  Payment
                </th>
                <th scope="col" style={{ width: "11%" }}>
                  Report
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>19</Link>
                </td>
                <td>
                  Tiki Hut
                  <span className="subline">Emergency backup, Cape Coral</span>
                </td>
                <td>
                  <Pill tone="amber">Work order</Pill>
                </td>
                <td>Not booked</td>
                <td>
                  <div className="person">
                    <Avatar tone="amber">?</Avatar>Unassigned
                  </div>
                </td>
                <td className="num"></td>
                <td className="num">$220.00</td>
                <td>
                  <Pill tone="neutral">No invoice</Pill>
                </td>
                <td>
                  <Pill tone="neutral">Not started</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>18</Link>
                </td>
                <td>
                  Ocean Wok
                  <span className="subline">Monthly cleaning, Fort Myers</span>
                </td>
                <td>
                  <Pill tone="amber">Work order</Pill>
                </td>
                <td>Not booked</td>
                <td>
                  <div className="person">
                    <Avatar tone="amber">?</Avatar>Unassigned
                  </div>
                </td>
                <td className="num"></td>
                <td className="num">$220.00</td>
                <td>
                  <Pill tone="neutral">No invoice</Pill>
                </td>
                <td>
                  <Pill tone="neutral">Not started</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>17</Link>
                </td>
                <td>
                  Coastal Kitchens
                  <span className="subline">Palm Diner, Lehigh Acres</span>
                </td>
                <td>
                  <Pill tone="blue">In progress</Pill>
                </td>
                <td>Today 10:30 AM</td>
                <td>
                  <div className="person">
                    <Avatar>LR</Avatar>Luis
                  </div>
                </td>
                <td className="num"></td>
                <td className="num">$170.00</td>
                <td>
                  <Pill tone="neutral">Draft</Pill>
                </td>
                <td>
                  <Pill tone="blue">In progress</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>16</Link>
                </td>
                <td>
                  Coastal Kitchens
                  <span className="subline">Bayside Grill, Naples</span>
                </td>
                <td>
                  <Pill tone="green">Completed</Pill>
                </td>
                <td>Today 8:00 AM</td>
                <td>
                  <div className="person">
                    <Avatar>LR</Avatar>Luis
                  </div>
                </td>
                <td className="num">335</td>
                <td className="num">$395.00</td>
                <td>
                  <Pill tone="amber">Sent</Pill>
                </td>
                <td>
                  <Pill tone="amber">Held</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>15</Link>
                </td>
                <td>
                  Mango Bar<span className="subline">Fort Myers</span>
                </td>
                <td>
                  <Pill tone="green">Completed</Pill>
                </td>
                <td>Tue 22 Dec</td>
                <td>
                  <div className="person">
                    <Avatar>LR</Avatar>Luis
                  </div>
                </td>
                <td className="num">95</td>
                <td className="num">$220.00</td>
                <td>
                  <Pill tone="green">Paid</Pill>
                </td>
                <td>
                  <Pill tone="green">Sent</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>14</Link>
                </td>
                <td>
                  Sunrise Cafe<span className="subline">Naples</span>
                </td>
                <td>
                  <Pill tone="green">Completed</Pill>
                </td>
                <td>Mon 21 Dec</td>
                <td>
                  <div className="person">
                    <Avatar>LR</Avatar>Luis
                  </div>
                </td>
                <td className="num">210</td>
                <td className="num">$320.00</td>
                <td>
                  <Pill tone="red">Overdue</Pill>
                </td>
                <td>
                  <Pill tone="amber">Held</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>13</Link>
                </td>
                <td>
                  Reef Sushi<span className="subline">Naples</span>
                </td>
                <td>
                  <Pill tone="green">Completed</Pill>
                </td>
                <td>Fri 11 Dec</td>
                <td>
                  <div className="person">
                    <Avatar tone="blue">DP</Avatar>Drashya
                  </div>
                </td>
                <td className="num">48</td>
                <td className="num">$175.00</td>
                <td>
                  <Pill tone="green">Paid</Pill>
                </td>
                <td>
                  <Pill tone="green">Sent</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>12</Link>
                </td>
                <td>
                  Lakeside Deli<span className="subline">Fort Myers</span>
                </td>
                <td>
                  <Pill tone="green">Completed</Pill>
                </td>
                <td>Wed 2 Dec</td>
                <td>
                  <div className="person">
                    <Avatar>LR</Avatar>Luis
                  </div>
                </td>
                <td className="num">180</td>
                <td className="num">$270.00</td>
                <td>
                  <Pill tone="green">Paid</Pill>
                </td>
                <td>
                  <Pill tone="green">Sent</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.job(SAMPLE.jobId)}>11</Link>
                </td>
                <td>
                  Coastal Kitchens
                  <span className="subline">Palm Diner, Lehigh Acres</span>
                </td>
                <td>
                  <Pill tone="green">Completed</Pill>
                </td>
                <td>Mon 23 Nov</td>
                <td>
                  <div className="person">
                    <Avatar>LR</Avatar>Luis
                  </div>
                </td>
                <td className="num">88</td>
                <td className="num">$170.00</td>
                <td>
                  <Pill tone="green">Paid</Pill>
                </td>
                <td>
                  <Pill tone="green">Sent</Pill>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="card__footer">
          <span className="muted">Showing 9 of 86 jobs</span>
          <div className="row">
            <Button variant="secondary">Previous</Button>
            <Button variant="secondary">Next</Button>
          </div>
        </div>
      </div>
      <p className="muted">
        Report column: held means the invoice is unpaid, so the customer has not
        received the service report yet.
      </p>
    </>
  );
}
