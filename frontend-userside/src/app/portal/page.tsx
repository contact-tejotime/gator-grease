import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { requireRole } from "@/lib/api";
import { firstName } from "@/lib/format";

export const metadata: Metadata = { title: "Your account at a glance" };

/** Customer E. The portal. Its lists arrive with the customer portal module. */
export default function PortalPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Portal />
    </Suspense>
  );
}

async function Portal() {
  const user = await requireRole("customer");
  return (
    <>
      <h1>Hi {firstName(user.name)}</h1>
      <div className="card">
        <p className="muted">
          Nothing here yet. Your visits, quotes, invoices and documents will
          show on this page.
        </p>
      </div>
    </>
  );
}
