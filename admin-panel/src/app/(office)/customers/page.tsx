import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  Button,
  EmptyState,
  Filter,
  Icon,
  PageHead,
  PageSkeleton,
  Pager,
  Pill,
  Tab,
  Tabs,
} from "@/components/ui";
import { apiGet } from "@/lib/api";
import { date, plural, wholeMoney } from "@/lib/format";
import { FREQUENCIES, type Frequency } from "@/lib/jobs";
import { one, pick } from "@/lib/query";
import { routes } from "@/lib/routes";
import { phoneLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Customers" };

type List = {
  customers: {
    id: string;
    name: string;
    billingName: string | null;
    billingPhone: string | null;
    locationCount: number;
    contractCount: number;
    frequencies: Frequency[];
    nextServiceOn: string | null;
    overdue: boolean;
    yearlyCents: number;
  }[];
  counts: Record<keyof typeof VIEWS, number>;
  totals: {
    customers: number;
    locations: number;
    onContract: number;
    yearlyCents: number;
  };
  counties: string[];
  page: number;
  pageSize: number;
  total: number;
};

const VIEWS = {
  all: "All",
  on_contract: "On contract",
  overdue: "Service overdue",
  no_contract: "No contract",
  archived: "Archived",
} as const;

/** Office 6. Customers list. */
export default function CustomersPage(props: PageProps<"/customers">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customers {...props} />
    </Suspense>
  );
}

async function Customers({ searchParams }: PageProps<"/customers">) {
  const search = await searchParams;
  const list = await apiGet<List>(
    `/customers${pick(search, ["view", "county", "frequency", "sort", "page"])}`,
  );
  const view = one(search.view) ?? "all";
  return (
    <>
      <PageHead
        title="Customers"
        detail={`${plural(list.totals.customers, "customer")}, ${plural(list.totals.locations, "location")}. ${plural(list.totals.onContract, "customer")} on contract, worth ${wholeMoney(list.totals.yearlyCents)} a year.`}
      >
        <Button variant="secondary" href={routes.importCustomers}>
          Import
        </Button>
        <Button href={routes.newCustomer}>
          <Icon name="plus" /> New customer
        </Button>
      </PageHead>
      <Tabs label="Customer views">
        {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((name) => (
          <Tab
            key={name}
            href={
              name === "all"
                ? routes.customers
                : `${routes.customers}?view=${name}`
            }
            active={view === name}
            count={list.counts[name]}
          >
            {VIEWS[name]}
          </Tab>
        ))}
      </Tabs>
      <div className="row">
        <Filter
          name="county"
          label="County"
          options={[
            ["", "any"],
            ...list.counties.map((name): [string, string] => [name, name]),
          ]}
        />
        <Filter
          name="frequency"
          label="How often"
          options={[
            ["", "any"],
            ...(Object.keys(FREQUENCIES) as Frequency[]).map(
              (name): [string, string] => [name, FREQUENCIES[name]],
            ),
          ]}
        />
        <Filter
          name="sort"
          label="Sort"
          options={[
            ["name", "name"],
            ["newest", "newest first"],
            ["next_service", "next service"],
          ]}
        />
      </div>
      <div className="card card--flush">
        {list.customers.length === 0 ? (
          <EmptyState title="No customers here">
            {list.totals.customers === 0 &&
              "Add the first one, or import a list."}
          </EmptyState>
        ) : (
          <table className="table table--cards">
            <thead>
              <tr>
                <th scope="col">Customer</th>
                <th scope="col">Phone</th>
                <th scope="col">Locations</th>
                <th scope="col">Contract</th>
                <th scope="col">Next service</th>
              </tr>
            </thead>
            <tbody>
              {list.customers.map((customer) => (
                <tr key={customer.id}>
                  <td>
                    <Link href={routes.customer(customer.id)}>
                      {customer.name}
                    </Link>
                    <span className="subline">{customer.billingName}</span>
                  </td>
                  <td data-label="Phone">
                    {customer.billingPhone
                      ? phoneLabel(customer.billingPhone)
                      : "Not set"}
                  </td>
                  <td data-label="Locations">{customer.locationCount}</td>
                  <td data-label="Contract">
                    {customer.contractCount === 0 ? (
                      <span className="muted">None</span>
                    ) : (
                      <>
                        {customer.frequencies
                          .map((name) => FREQUENCIES[name])
                          .join(", ")}
                        <span className="subline">
                          {wholeMoney(customer.yearlyCents)} a year
                        </span>
                      </>
                    )}
                  </td>
                  <td data-label="Next service">
                    {customer.nextServiceOn ? (
                      customer.overdue ? (
                        <Pill tone="red">
                          Overdue,{" "}
                          {date(customer.nextServiceOn, { year: undefined })}
                        </Pill>
                      ) : (
                        date(customer.nextServiceOn, { year: undefined })
                      )
                    ) : (
                      <span className="muted">Not planned</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pager
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          noun="customers"
        />
      </div>
    </>
  );
}
