import type { Metadata } from "next";
import { ImportCustomers } from "@/components/customers/ImportCustomers";
import { Button, PageHead } from "@/components/ui";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Import customers" };

const COLUMNS = [
  "Customer",
  "Contact",
  "Phone",
  "Email",
  "Location",
  "Address",
  "City",
  "State",
  "Zip",
  "County",
  "Site contact",
  "Site phone",
  "Trap type",
  "Trap gallons",
];
const EXAMPLE = [
  COLUMNS.join(","),
  "Blue Heron Group,Ana Cruz,239-555-0100,ana@blueheron.example,Blue Heron Cafe,12 Gulf Rd,Naples,FL,34102,Collier,Joe Park,239-555-0101,Inside trap,50",
].join("\n");

/** Adds customers from the CSV file of another system. */
export default function ImportPage() {
  return (
    <>
      <PageHead
        title="Import customers"
        trail={[{ label: "Customers", href: routes.customers }]}
      />
      <div className="card stack">
        <h2>The file</h2>
        <p>
          A CSV file with one row per location. Rows with the same customer name
          become one customer. The first row names the columns:
        </p>
        <p className="muted">{COLUMNS.join(", ")}</p>
        <p>
          Customer, address, city and county are needed. The rest may be empty.
          Nothing is saved until you have seen what will be added.
        </p>
        <div>
          <a
            className="btn btn--secondary"
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(EXAMPLE)}`}
            download="customers-example.csv"
          >
            Download an example
          </a>
        </div>
      </div>
      <ImportCustomers />
      <div>
        <Button variant="quiet" href={routes.customers}>
          Back to customers
        </Button>
      </div>
    </>
  );
}
