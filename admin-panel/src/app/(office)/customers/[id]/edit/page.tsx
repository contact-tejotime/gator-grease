import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerForm } from "@/components/customers/CustomerForm";
import { PageHead, PageSkeleton } from "@/components/ui";
import { apiGet } from "@/lib/api";
import type { CustomerRecord } from "@/lib/customers";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Edit customer" };

type Props = PageProps<"/customers/[id]/edit">;

export default function EditCustomerPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditCustomer {...props} />
    </Suspense>
  );
}

async function EditCustomer({ params }: Props) {
  const { id } = await params;
  const { customer } = await apiGet<CustomerRecord>(`/customers/${id}`);
  return (
    <>
      <PageHead
        title="Edit customer"
        trail={[
          { label: "Customers", href: routes.customers },
          { label: customer.name, href: routes.customer(id) },
        ]}
      />
      <div className="card form-card">
        <CustomerForm customer={customer} />
      </div>
    </>
  );
}
