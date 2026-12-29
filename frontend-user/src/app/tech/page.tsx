import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccountLink } from "@/components/mobile/AccountLink";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Button, Pill, ProgressBar } from "@/components/ui";
import { apiGet, requireRole } from "@/lib/api";
import { date, firstName, number, plural, time } from "@/lib/format";
import { routes } from "@/lib/routes";
import { BOOKING_STATUS, type Today } from "@/lib/scheduling";

export const metadata: Metadata = { title: "Today" };

/** Technician 1. Today. */
export default function TechTodayPage() {
  return (
    <Suspense fallback={<MobileSkeleton wide />}>
      <TodayContent />
    </Suspense>
  );
}

async function TodayContent() {
  const user = await requireRole("technician");
  const today = await apiGet<Today>("/tech/today");
  const { truck, bookings, timeZone, load } = today;
  const next = bookings.find((item) => item.id === today.nextId) ?? null;
  const visits = bookings.filter((item) => item.kind === "visit");
  const left = truck ? truck.capacityGallons - truck.onBoardGallons : null;
  const action = next?.jobId
    ? {
        href: routes.tech.job(next.jobId),
        label: `${next.status === "on_site" ? "Continue" : "Open"} ${next.location}`,
      }
    : next?.kind === "disposal_run" && load
      ? {
          href: routes.tech.disposal(load.id),
          label: "Start the disposal run",
        }
      : null;
  return (
    <>
      <header className="mobile__header">
        <div className="spread">
          <span className="muted">{date(today.date, { weekday: "long" })}</span>
          <AccountLink user={user} />
        </div>
        <h1>Hi {firstName(user.name)}</h1>
        <span className="muted">
          {truck
            ? `${truck.name}: ${number(truck.onBoardGallons)} of ${number(truck.capacityGallons)} gallons`
            : "No truck set for you"}
          {visits.length > 0 &&
            `. ${plural(visits.length, "visit")}, ${today.doneCount} done`}
        </span>
      </header>
      <main className="mobile__body mobile__body--wide">
        <div className="columns columns--pc">
          <section className="columns__main job-list" aria-label="Today's jobs">
            <span className="label">Today&apos;s jobs</span>
            {bookings.length === 0 && (
              <div className="card">
                <p className="muted">No jobs are booked for you today.</p>
              </div>
            )}
            {bookings.map((item) => {
              const status = BOOKING_STATUS[item.status];
              const inner = (
                <>
                  <div className="spread">
                    <b>{time(item.startsAt, timeZone)}</b>
                    <Pill tone={status.tone}>{status.label}</Pill>
                  </div>
                  <b className="text-lg">
                    {item.kind === "visit"
                      ? item.location
                      : item.kind === "disposal_run"
                        ? "Disposal run"
                        : "Site survey"}
                  </b>
                  <span className="muted">
                    {item.kind === "visit"
                      ? `${item.address}, ${item.city}`
                      : (item.note ?? `${item.durationMinutes} minutes`)}
                  </span>
                  {item.kind === "visit" && item.category === "emergency" && (
                    <Pill tone="red">Emergency</Pill>
                  )}
                </>
              );
              const href = item.jobId
                ? routes.tech.job(item.jobId)
                : item.kind === "disposal_run" && load && item.status !== "done"
                  ? routes.tech.disposal(load.id)
                  : null;
              return href ? (
                <Link
                  key={item.id}
                  href={href}
                  className="card card--link stack gap-4"
                >
                  {inner}
                </Link>
              ) : (
                <div key={item.id} className="card stack gap-4">
                  {inner}
                </div>
              );
            })}
          </section>
          <div className="columns__side">
            {next && action && (
              <div className="card stack pc-only">
                <span className="label">
                  Next, {time(next.startsAt, timeZone)}
                </span>
                <Button href={action.href} block>
                  {action.label}
                </Button>
              </div>
            )}
            {truck && left !== null && (
              <div className="card stack gap-6">
                <span className="label">{truck.name}</span>
                <ProgressBar
                  value={(truck.onBoardGallons / truck.capacityGallons) * 100}
                  label={`${number(truck.onBoardGallons)} of ${number(truck.capacityGallons)} gallons on board`}
                />
                <span className="muted">
                  {left > 0
                    ? `Room for ${number(left)} more gallons before disposal`
                    : "The truck is full: do the disposal run first"}
                </span>
                {load && truck.onBoardGallons > 0 && (
                  <Link href={routes.tech.disposal(load.id)}>
                    Record the disposal run, load {load.label}
                  </Link>
                )}
              </div>
            )}
            {next?.jobId && (
              <Link href={routes.tech.handBack(next.jobId)}>
                Cannot do a job? Tell the office
              </Link>
            )}
          </div>
        </div>
      </main>
      {action && (
        <footer className="mobile__footer not-pc">
          <Button href={action.href} block>
            {action.label}
          </Button>
        </footer>
      )}
    </>
  );
}
