import type { Metadata } from "next";
import { Button, Grid, Pill } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Invoices" };

/** Office 12. Invoices and report release. Sample content from the design: replace with data. */
export default function InvoicesPage() {
  return (
    <>
      <div className="spread">
        <div>
          <h1>Invoices</h1>
          <p className="muted">
            The service report goes to the customer only after full payment
          </p>
        </div>
        <Button>New invoice</Button>
      </div>
      <Grid min={170}>
        <div className="card stat">
          <span className="label">Awaiting payment</span>
          <b>$2,850</b>
        </div>
        <div className="card stat">
          <span className="label">Paid this month</span>
          <b>$25,650</b>
        </div>
        <div className="card stat">
          <span className="label">Reports released</span>
          <b>80</b>
        </div>
        <div className="card stat">
          <span className="label">Reports held</span>
          <b>9</b>
        </div>
      </Grid>
      <Grid min={320}>
        <div className="card stack span-2">
          <h2>All invoices</h2>
          <div className="table-scroll">
            <table className="table" style={{ minWidth: 600 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "13%" }}>
                    Invoice
                  </th>
                  <th scope="col" style={{ width: "27%" }}>
                    Customer
                  </th>
                  <th scope="col" style={{ width: "10%" }}>
                    Job
                  </th>
                  <th className="num" scope="col" style={{ width: "14%" }}>
                    Total
                  </th>
                  <th scope="col" style={{ width: "16%" }}>
                    Payment
                  </th>
                  <th scope="col" style={{ width: "20%" }}>
                    Service report
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>INV-0117</td>
                  <td>
                    Coastal Kitchens<span className="subline">Palm Diner</span>
                  </td>
                  <td>17</td>
                  <td className="num">$170.00</td>
                  <td>
                    <Pill tone="neutral">Draft</Pill>
                  </td>
                  <td>
                    <Pill tone="neutral">Not ready</Pill>
                  </td>
                </tr>
                <tr>
                  <td>INV-0116</td>
                  <td>
                    Coastal Kitchens
                    <span className="subline">Bayside Grill</span>
                  </td>
                  <td>16</td>
                  <td className="num">$395.00</td>
                  <td>
                    <Pill tone="amber">Due in 7 days</Pill>
                  </td>
                  <td>
                    <Pill tone="amber">Held</Pill>
                  </td>
                </tr>
                <tr>
                  <td>INV-0115</td>
                  <td>Mango Bar</td>
                  <td>15</td>
                  <td className="num">$220.00</td>
                  <td>
                    <Pill tone="green">Paid online</Pill>
                  </td>
                  <td>
                    <Pill tone="green">Sent 22 Dec</Pill>
                  </td>
                </tr>
                <tr>
                  <td>INV-0114</td>
                  <td>Sunrise Cafe</td>
                  <td>14</td>
                  <td className="num">$320.00</td>
                  <td>
                    <Pill tone="red">2 days overdue</Pill>
                  </td>
                  <td>
                    <Pill tone="amber">Held</Pill>
                  </td>
                </tr>
                <tr>
                  <td>INV-0113</td>
                  <td>Reef Sushi</td>
                  <td>13</td>
                  <td className="num">$175.00</td>
                  <td>
                    <Pill tone="green">Paid in cash</Pill>
                  </td>
                  <td>
                    <Pill tone="green">Sent 12 Dec</Pill>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div className="card stack">
          <div className="spread">
            <h2>INV-0116</h2>
            <Pill tone="amber">Sent</Pill>
          </div>
          <p>
            <span className="label">Bill to</span>
            <br />
            Coastal Kitchens LLC, Maria Lopez
          </p>
          <p>
            <span className="label">Lines</span>
            <br />
            Trap cleaning, 301 to 400 gallons: $395.00
            <br />
            Tax: $0.00
          </p>
          <p>
            <span className="label">Balance due</span>
            <br />
            <b className="text-2xl">$395.00</b>
          </p>
          <p className="muted">
            Terms: 7 days. Other choice: cash on delivery. Online payment link
            included. Saved cards are charged when the visit is completed.
            Technicians can take payment on site.
          </p>
          <div className="row">
            <Button href={routes.customer.pay(SAMPLE.invoiceId)}>
              Send by email
            </Button>
            <Button
              href={routes.customer.pay(SAMPLE.invoiceId)}
              variant="secondary"
            >
              Send by text
            </Button>
          </div>
          <Button variant="secondary">Record cash or check payment</Button>
          <p className="muted">
            When the balance reaches zero, the report PDF is emailed once and
            the job diary records it.
          </p>
        </div>
      </Grid>
    </>
  );
}
