import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArchiveCustomer } from "@/components/customers/ArchiveCustomer";
import { PortalAccess } from "@/components/customers/PortalAccess";
import { SavedCard } from "@/components/customers/SavedCard";
import { ViewPortal } from "@/components/customers/ViewPortal";
import {
  Button,
  EmptyState,
  Grid,
  Notice,
  PageHead,
  PageSkeleton,
  Tab,
  Tabs,
} from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import {
  addressLine,
  termsLabel,
  trapsLabel,
  type CustomerRecord,
  type PortalUser,
} from "@/lib/customers";
import { plural } from "@/lib/format";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";
import { phoneLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Customer" };

type Props = PageProps<"/customers/[id]">;

/** Office 7. Customer and locations. */
export default function CustomerPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CustomerContent {...props} />
    </Suspense>
  );
}

async function CustomerContent({ params, searchParams }: Props) {
  const { id } = await params;
  const tab = one((await searchParams).tab) ?? "overview";
  const [user, record, { users }] = await Promise.all([
    getCurrentUser(),
    apiGet<CustomerRecord>(`/customers/${id}`),
    apiGet<{ users: PortalUser[] }>(`/customers/${id}/portal-users`),
  ]);
  const { customer } = record;
  return (
    <>
      <PageHead
        title={customer.name}
        trail={[{ label: "Customers", href: routes.customers }]}
      >
        <Button variant="secondary" href={routes.editCustomer(id)}>
          Edit
        </Button>
        <Button variant="secondary" href={routes.newLocation(id)}>
          Add location
        </Button>
        <Button variant="secondary" href={`${routes.contracts}?customer=${id}`}>
          Contracts
        </Button>
        <ViewPortal customerId={id} />
        <Button href={routes.newJobFor(id)}>New job</Button>
      </PageHead>
      {customer.archivedAt && (
        <Notice>
          This customer is archived. Lists and searches leave it out.
        </Notice>
      )}
      <Tabs label="Customer sections">
        <Tab href={routes.customer(id)} active={tab === "overview"}>
          Overview
        </Tab>
        <Tab href={routes.jobsOf(id)}>Jobs</Tab>
        <Tab
          href={routes.customerTab(id, "portal")}
          active={tab === "portal"}
          count={users.length}
        >
          Portal access
        </Tab>
      </Tabs>
      {tab === "portal" ? (
        <PortalAccess customerId={id} users={users} />
      ) : (
        <Overview {...record} timeZone={user.company.timeZone} />
      )}
    </>
  );
}

function Overview({
  customer,
  savedCard,
  locations,
  timeZone,
}: CustomerRecord & { timeZone: string }) {
  const billing = [
    customer.billingAddress,
    customer.billingCity &&
      [customer.billingCity, customer.billingState, customer.billingZip]
        .filter(Boolean)
        .join(" "),
  ].filter(Boolean);
  return (
    <>
      <Grid min={220}>
        <div className="card stack">
          <span className="label">Owner and billing</span>
          <p>
            <b>{customer.billingName ?? customer.name}</b>
            {customer.billingPhone && (
              <>
                <br />
                <a href={`tel:${customer.billingPhone}`}>
                  {phoneLabel(customer.billingPhone)}
                </a>
              </>
            )}
            {billing.length > 0 && (
              <>
                <br />
                {billing.join(", ")}
              </>
            )}
          </p>
          <p className="muted">
            Terms: {termsLabel(customer.termsDays)}.{" "}
            {customer.invoiceMode === "per_visit"
              ? "One invoice per visit."
              : "One combined invoice."}{" "}
            The service report is released after payment.
          </p>
        </div>
        <div className="card stack">
          <span className="label">Documents go to</span>
          <b className="break-word">
            {customer.documentsEmail ?? "No email yet"}
          </b>
          <p className="muted">
            Invoices, reports and manifests for{" "}
            {locations.length > 1
              ? `all ${locations.length} locations`
              : "this customer"}{" "}
            go to this one address. A location can add its own copy.
          </p>
        </div>
        {savedCard && (
          <SavedCard
            customerId={customer.id}
            card={savedCard}
            timeZone={timeZone}
          />
        )}
        {customer.notes && (
          <div className="card stack">
            <span className="label">Notes for the office</span>
            <p className="pre-line">{customer.notes}</p>
          </div>
        )}
      </Grid>
      <div className="card stack">
        <h2>Locations</h2>
        {locations.length === 0 ? (
          <EmptyState title="No locations yet">
            Add the kitchen and its traps before the first job.
          </EmptyState>
        ) : (
          <table className="table table--cards">
            <thead>
              <tr>
                <th scope="col">Location</th>
                <th scope="col">Traps</th>
                <th scope="col">Contract</th>
                <th scope="col">Onsite contact</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((place) => (
                <tr key={place.id}>
                  <td>
                    <Link href={routes.location(place.id)}>{place.name}</Link>
                    <span className="subline">{addressLine(place)}</span>
                  </td>
                  <td data-label="Traps">{trapsLabel(place.traps)}</td>
                  <td data-label="Contract">
                    {place.contract ? (
                      <Link href={routes.contract(place.contract.id)}>
                        {place.contract.frequencyLabel}
                        {place.contract.status === "not_signed" &&
                          ", not signed"}
                      </Link>
                    ) : (
                      <Link href={routes.newContractFor(place.id)}>
                        Make one
                      </Link>
                    )}
                  </td>
                  <td data-label="Contact">
                    <span>
                      {place.contactName ?? "Not set"}
                      {place.contactPhone && (
                        <span className="subline">
                          {phoneLabel(place.contactPhone)}
                        </span>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted">
        {plural(locations.length, "location")}.{" "}
        <ArchiveCustomer id={customer.id} archived={!!customer.archivedAt} />
      </p>
    </>
  );
}
