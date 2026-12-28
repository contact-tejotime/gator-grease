import type { Metadata } from "next";
import { Suspense } from "react";
import { LocationForm } from "@/components/customers/LocationForm";
import { PageHead, PageSkeleton } from "@/components/ui";
import { apiGet } from "@/lib/api";
import type { CustomerRecord } from "@/lib/customers";
import { one } from "@/lib/query";
import { addedFor, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "New location" };

type Props = PageProps<"/customers/[id]/locations/new">;

export default function NewLocationPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewLocation {...props} />
    </Suspense>
  );
}

async function NewLocation({ params, searchParams }: Props) {
  const { id } = await params;
  // Added from a new contract or job: saving goes on to it.
  const then = addedFor(one((await searchParams).then));
  const { customer } = await apiGet<CustomerRecord>(`/customers/${id}`);
  return (
    <>
      <PageHead
        title="New location"
        trail={[
          { label: "Customers", href: routes.customers },
          { label: customer.name, href: routes.customer(id) },
        ]}
        detail={
          then === "contract"
            ? "The kitchen, its traps, and how the technician gets in. Then the contract."
            : then === "job"
              ? "The kitchen, its traps, and how the technician gets in. Then the job."
              : "The kitchen, its traps, and how the technician gets in."
        }
      />
      <div className="card form-card">
        <LocationForm customerId={id} then={then} />
      </div>
    </>
  );
}
