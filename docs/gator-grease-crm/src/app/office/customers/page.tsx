import type { Metadata } from "next";
import Link from "next/link";
import { Button, Chip, Icon, Pill, Tab, Tabs } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Customers" };

/** Office 6. Customers list. Sample content from the design: replace with data. */
export default function CustomersPage() {
  return (
    <>
      <div className="spread">
        <div>
          <h1>Customers</h1>
          <p className="muted">64 customers, 97 locations</p>
        </div>
        <div className="row">
          <Button variant="secondary">Import</Button>
          <Button href={routes.office.customer(SAMPLE.customerId)}>
            <Icon name="plus" /> New customer
          </Button>
        </div>
      </div>
      <Tabs label="Customer views">
        <Tab active count={64}>
          All
        </Tab>
        <Tab count={41}>On contract</Tab>
        <Tab count={3}>Service overdue</Tab>
        <Tab count={9}>Owes money</Tab>
        <Tab count={23}>No contract</Tab>
      </Tabs>
      <div className="row">
        <Chip>County: any</Chip>
        <Chip>Frequency: any</Chip>
        <Chip>Sort: next service</Chip>
      </div>
      <div className="card card--flush">
        <div className="table-scroll">
          <table className="table" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: "28%" }}>
                  Customer
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  Locations
                </th>
                <th scope="col" style={{ width: "18%" }}>
                  Next service
                </th>
                <th className="num" scope="col" style={{ width: "14%" }}>
                  Contract per year
                </th>
                <th className="num" scope="col" style={{ width: "12%" }}>
                  Balance
                </th>
                <th scope="col" style={{ width: "16%" }}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Coastal Kitchens LLC
                  </Link>
                  <span className="subline">Maria Lopez, 239-555-0142</span>
                </td>
                <td>3</td>
                <td>Today, Palm Diner</td>
                <td className="num">$6,260</td>
                <td className="num">$395.00</td>
                <td>
                  <Pill tone="red">1 location overdue</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Tiki Hut
                  </Link>
                  <span className="subline">Sam Ortiz, 239-555-0119</span>
                </td>
                <td>1</td>
                <td>Emergency, not booked</td>
                <td className="num">$2,640</td>
                <td className="num">$0.00</td>
                <td>
                  <Pill tone="amber">Needs booking</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Ocean Wok
                  </Link>
                  <span className="subline">Lin Chen, 239-555-0164</span>
                </td>
                <td>1</td>
                <td>Not booked</td>
                <td className="num">$2,640</td>
                <td className="num">$0.00</td>
                <td>
                  <Pill tone="amber">Needs booking</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Sunrise Cafe
                  </Link>
                  <span className="subline">Dana Reed, 239-555-0107</span>
                </td>
                <td>1</td>
                <td>14 Feb 2027</td>
                <td className="num">$1,920</td>
                <td className="num">$320.00</td>
                <td>
                  <Pill tone="red">Invoice overdue</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Reef Sushi
                  </Link>
                  <span className="subline">Aki Tanaka, 239-555-0173</span>
                </td>
                <td>1</td>
                <td>Tomorrow, 11:00 AM</td>
                <td className="num">$4,550</td>
                <td className="num">$0.00</td>
                <td>
                  <Pill tone="green">On schedule</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Lakeside Deli
                  </Link>
                  <span className="subline">Tom Becker, 239-555-0151</span>
                </td>
                <td>1</td>
                <td>4 Jan 2027</td>
                <td className="num">$3,240</td>
                <td className="num">$0.00</td>
                <td>
                  <Pill tone="amber">Asked to cancel</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Mango Bar
                  </Link>
                  <span className="subline">Rosa Diaz, 239-555-0128</span>
                </td>
                <td>1</td>
                <td>22 Jan 2027</td>
                <td className="num">$2,640</td>
                <td className="num">$0.00</td>
                <td>
                  <Pill tone="green">On schedule</Pill>
                </td>
              </tr>
              <tr>
                <td>
                  <Link href={routes.office.customer(SAMPLE.customerId)}>
                    Gulf Pizza
                  </Link>
                  <span className="subline">Nick Russo, 239-555-0190</span>
                </td>
                <td>2</td>
                <td>Today, 1:00 PM</td>
                <td className="num">$3,360</td>
                <td className="num">$0.00</td>
                <td>
                  <Pill tone="green">On schedule</Pill>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="card__footer">
          <span className="muted">Showing 8 of 64 customers</span>
          <div className="row">
            <Button variant="secondary">Previous</Button>
            <Button variant="secondary">Next</Button>
          </div>
        </div>
      </div>
    </>
  );
}
