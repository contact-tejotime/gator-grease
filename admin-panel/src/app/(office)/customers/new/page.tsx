import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerForm } from "@/components/customers/CustomerForm";
import { PageHead, PageSkeleton } from "@/components/ui";
import { one } from "@/lib/query";
import { addedFor, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "New customer" };

/** A new customer. Their first location follows on the next page. */
export default function NewCustomerPage(props: PageProps<"/customers/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewCustomer {...props} />
    </Suspense>
  );
}

async function NewCustomer({ searchParams }: PageProps<"/customers/new">) {
  // Added from a new contract: after the location, back to the contract.
  const then = addedFor(one((await searchParams).then));
  return (
    <>
      <PageHead
        title="New customer"
        trail={
          then === "contract"
            ? [
                { label: "Contracts", href: routes.contracts },
                { label: "New recurring job", href: routes.newContract },
              ]
            : [{ label: "Customers", href: routes.customers }]
        }
        detail={
          then === "contract"
            ? "First who pays. The kitchen and its traps come next, then the contract."
            : "First who pays. The kitchen and its traps come next."
        }
      />
      <div className="card form-card">
        <CustomerForm then={then} />
      </div>
    </>
  );
}
