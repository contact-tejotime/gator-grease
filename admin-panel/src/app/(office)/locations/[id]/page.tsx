import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteDetails } from "@/components/customers/SiteDetails";
import { TrapList } from "@/components/customers/TrapList";
import { Button, Notice, PageHead, PageSkeleton } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { addressLine, type LocationPage } from "@/lib/customers";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Location" };

type Props = PageProps<"/locations/[id]">;

/** One kitchen: its traps, and what the technician needs to get in. */
export default function LocationDetailPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LocationDetail {...props} />
    </Suspense>
  );
}

async function LocationDetail({ params }: Props) {
  const { id } = await params;
  const location = await apiGet<LocationPage>(`/locations/${id}`);
  const { customer } = location;
  return (
    <>
      <PageHead
        title={location.name}
        trail={[
          { label: "Customers", href: routes.customers },
          { label: customer.name, href: routes.customer(customer.id) },
        ]}
        detail={addressLine(location)}
      >
        <Button variant="secondary" href={routes.newContractFor(id)}>
          New recurring job
        </Button>
        <Button href={routes.newJobFor(customer.id)}>New job</Button>
      </PageHead>
      {location.archivedAt && (
        <Notice>This location is archived. New jobs cannot use it.</Notice>
      )}
      <div className="split">
        <div className="split__main">
          <TrapList locationId={id} traps={location.traps} />
        </div>
        <div className="split__side">
          <SiteDetails location={location} />
        </div>
      </div>
    </>
  );
}
