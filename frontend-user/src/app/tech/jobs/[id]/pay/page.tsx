import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { TakePayment } from "@/components/tech/TakePayment";
import { Button } from "@/components/ui";
import { apiGetReady, requireRole } from "@/lib/api";
import type { TechPayment } from "@/lib/invoices";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Take payment" };

type Props = PageProps<"/tech/jobs/[id]/pay">;

/** Technician 4a. Payment on site. */
export default function TechPaymentPage(props: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechPaymentContent {...props} />
    </Suspense>
  );
}

async function TechPaymentContent({ params }: Props) {
  const user = await requireRole("technician");
  const { id } = await params;
  const view = await apiGetReady<TechPayment>(`/tech/jobs/${id}/payment`);
  if (!view) {
    // Not the day of the visit anymore: the office records it.
    return (
      <>
        <header className="mobile__header">
          <Link href={routes.tech.today}>Back to today</Link>
          <h1>Take payment</h1>
        </header>
        <main className="mobile__body">
          <div className="card stack gap-6">
            <b>No payment to take here</b>
            <span>
              Payments on site are taken on the day of the visit. Give the money
              to the office: they record it.
            </span>
          </div>
        </main>
        <footer className="mobile__footer">
          <Button href={routes.tech.today} block>
            Back to today&apos;s jobs
          </Button>
        </footer>
      </>
    );
  }
  return <TakePayment view={view} timeZone={user.company.timeZone} />;
}
