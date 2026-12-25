import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestForm } from "@/components/portal/RequestForm";
import { EmptyState, PageHead, PageSkeleton } from "@/components/ui";
import { apiGet, requireRole } from "@/lib/api";
import { portalPaths, type Overview } from "@/lib/portal";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Request a service" };

type Props = PageProps<"/portal/request">;

/** "Request a service": the office gets it, and calls to plan the visit. */
export default function RequestPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Request {...props} />
    </Suspense>
  );
}

async function Request({ searchParams }: Props) {
  await requireRole("customer");
  const overview = await apiGet<Overview>(portalPaths.overview);
  const wanted = one((await searchParams).location) ?? null;
  const places = overview.locations.map(({ id, name, city }) => ({
    id,
    name,
    city,
  }));
  return (
    <>
      <PageHead
        title="Request a service"
        trail={[{ label: "Your locations", href: routes.customer.portal }]}
        detail="The office calls you to plan the visit."
      />
      <div className="card form-card">
        {places.length === 0 ? (
          <EmptyState title="No locations yet">
            Ask the office to add your restaurants.
          </EmptyState>
        ) : (
          <RequestForm
            places={places}
            placeId={
              places.some((place) => place.id === wanted) ? wanted : null
            }
            readOnly={overview.readOnly}
          />
        )}
      </div>
    </>
  );
}
