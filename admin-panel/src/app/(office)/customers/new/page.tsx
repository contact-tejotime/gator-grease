import type { Metadata } from "next";
import { CustomerForm } from "@/components/customers/CustomerForm";
import { PageHead } from "@/components/ui";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "New customer" };

/** A new customer. Their first location follows on the next page. */
export default function NewCustomerPage() {
  return (
    <>
      <PageHead
        title="New customer"
        trail={[{ label: "Customers", href: routes.customers }]}
        detail="First who pays. The kitchen and its traps come next."
      />
      <div className="card form-card">
        <CustomerForm />
      </div>
    </>
  );
}
