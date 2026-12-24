import type { Metadata } from "next";
import { Suspense } from "react";
import { NewContract } from "@/components/contracts/NewContract";
import { PageHead, PageSkeleton } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import type { LocationPage } from "@/lib/customers";
import { localDay } from "@/lib/format";
import type { JobTemplate } from "@/lib/jobs";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";
import type { StaffMember } from "@/lib/staff";

export const metadata: Metadata = { title: "New recurring job" };

/** Office 5a. A contract made by hand. */
export default function NewContractPage(props: PageProps<"/contracts/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewContractContent {...props} />
    </Suspense>
  );
}

async function NewContractContent({
  searchParams,
}: PageProps<"/contracts/new">) {
  const locationId = one((await searchParams).location);
  const [user, place, { templates }, { staff }] = await Promise.all([
    getCurrentUser(),
    locationId
      ? apiGet<LocationPage>(`/locations/${encodeURIComponent(locationId)}`)
      : null,
    apiGet<{ templates: JobTemplate[] }>("/job-templates"),
    apiGet<{ staff: StaffMember[] }>("/staff"),
  ]);
  return (
    <>
      <PageHead
        title="New recurring job"
        trail={[{ label: "Contracts", href: routes.contracts }]}
        detail="A contract books its visits by itself. Prices come from the price list for the traps at the location."
      />
      <NewContract
        place={place}
        templates={templates}
        technicians={staff.filter(
          (person) =>
            person.roles.includes("technician") && person.status === "active",
        )}
        today={localDay(new Date(), user.company.timeZone)}
      />
    </>
  );
}
