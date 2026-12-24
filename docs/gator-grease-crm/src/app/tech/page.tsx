import type { Metadata } from "next";
import Link from "next/link";
import { Button, Pill, ProgressBar } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Today" };

/** Technician 1. Today. Sample content from the design: replace with data. */
export default function TechTodayPage() {
  return (
    <>
      <header className="mobile__header">
        <span className="muted">Wednesday 23 December</span>
        <h1>Hi Luis</h1>
        <span className="muted">Truck 1: 640 of 1,000 gallons</span>
      </header>
      <main className="mobile__body">
        <span className="label">Today&apos;s jobs</span>
        <Link
          href={routes.tech.job(SAMPLE.jobId)}
          className="card card--link stack gap-4"
        >
          <div className="spread">
            <b>8:00 AM</b>
            <Pill tone="green">Completed</Pill>
          </div>
          <b className="text-lg">Bayside Grill</b>
          <span className="muted">812 Bay St, Naples</span>
        </Link>
        <Link
          href={routes.tech.job(SAMPLE.jobId)}
          className="card card--link stack gap-4"
        >
          <div className="spread">
            <b>10:30 AM</b>
            <Pill tone="blue">In progress</Pill>
          </div>
          <b className="text-lg">Palm Diner</b>
          <span className="muted">4410 Lee Blvd, Lehigh Acres</span>
        </Link>
        <Link
          href={routes.tech.job(SAMPLE.jobId)}
          className="card card--link stack gap-4"
        >
          <div className="spread">
            <b>1:00 PM</b>
            <Pill tone="neutral">Scheduled</Pill>
          </div>
          <b className="text-lg">Gulf Pizza</b>
          <span className="muted">27 Shell Ave, Fort Myers</span>
        </Link>
        <div className="card stack gap-6">
          <span className="label">Truck load L-0042</span>
          <ProgressBar value={64} />
          <span className="muted">
            Room for 360 more gallons before disposal
          </span>
        </div>
        <Link href={routes.tech.handBack(SAMPLE.handBackJobId)}>
          Cannot do a job? Tell the office
        </Link>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.tech.job(SAMPLE.jobId)} block>
          Continue Palm Diner
        </Button>
      </footer>
    </>
  );
}
