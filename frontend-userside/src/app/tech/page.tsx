import type { Metadata } from "next";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { AccountLink } from "@/components/mobile/AccountLink";
import { requireRole } from "@/lib/api";
import { firstName, longDate } from "@/lib/format";

export const metadata: Metadata = { title: "Today" };

/** Technician 1. Today. The jobs arrive with scheduling. */
export default function TechTodayPage() {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <Today />
    </Suspense>
  );
}

async function Today() {
  const user = await requireRole("technician");
  return (
    <>
      <header className="mobile__header">
        <div className="spread">
          <span className="muted">
            {longDate(new Date(), user.company.timeZone)}
          </span>
          <AccountLink user={user} />
        </div>
        <h1>Hi {firstName(user.name)}</h1>
      </header>
      <main className="mobile__body">
        <span className="label">Today&apos;s jobs</span>
        <div className="card">
          <p className="muted">No jobs are booked for you today.</p>
        </div>
      </main>
    </>
  );
}
