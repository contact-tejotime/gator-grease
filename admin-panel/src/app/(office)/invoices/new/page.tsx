import type { Metadata } from "next";
import { Suspense } from "react";
import { NewInvoice } from "@/components/invoices/NewInvoice";
import { EmptyState, PageHead, PageSkeleton } from "@/components/ui";
import { apiGet } from "@/lib/api";
import type { ReadyJob } from "@/lib/invoices";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "New invoice" };

/** A draft invoice for completed jobs that are on none. */
export default function NewInvoicePage(props: PageProps<"/invoices/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewInvoiceContent {...props} />
    </Suspense>
  );
}

async function NewInvoiceContent({ searchParams }: PageProps<"/invoices/new">) {
  const customerId = one((await searchParams).customer);
  const { jobs } = await apiGet<{ jobs: ReadyJob[] }>("/invoices/ready");
  return (
    <>
      <PageHead
        title="New invoice"
        trail={[{ label: "Invoices", href: routes.invoices }]}
        detail="Each visit gets its draft invoice when it starts. Use this for a job that has none, or to bill several visits at once."
      />
      {jobs.length === 0 ? (
        <div className="card">
          <EmptyState title="Every completed job is on an invoice">
            A voided invoice puts its jobs back here.
          </EmptyState>
        </div>
      ) : (
        <NewInvoice jobs={jobs} customerId={customerId} />
      )}
    </>
  );
}
