import type { Metadata } from "next";
import { Suspense } from "react";
import { StartJob } from "@/components/jobs/StartJob";
import { PageHead, PageSkeleton } from "@/components/ui";
import { apiGet } from "@/lib/api";
import type { CustomerChoice, CustomerRecord } from "@/lib/customers";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "New job" };

/** Office 3, first step: who the job is for. The draft opens after it. */
export default function NewJobPage(props: PageProps<"/jobs/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewJob {...props} />
    </Suspense>
  );
}

async function NewJob({ searchParams }: PageProps<"/jobs/new">) {
  const customerId = one((await searchParams).customer);
  const record = customerId
    ? await apiGet<CustomerRecord>(
        `/customers/${encodeURIComponent(customerId)}`,
      )
    : null;
  const choices = record
    ? []
    : (await apiGet<{ customers: CustomerChoice[] }>("/customers/choices"))
        .customers;
  return (
    <>
      <PageHead
        title="New job"
        trail={[{ label: "Jobs", href: routes.jobs }]}
        detail="First the customer and the location. The rest fills itself in."
      />
      <StartJob customer={record} choices={choices} />
    </>
  );
}
