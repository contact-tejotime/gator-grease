import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RouteMap } from "@/components/customer/RouteMap";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { Avatar, Button, Icon, ProgressBar } from "@/components/ui";
import { SAMPLE, routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Technician on the way" };

type Props = PageProps<"/track/[jobId]">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

/** Customer B1. Technician on the way. */
export default function TrackPage({ params }: Props) {
  // The id is read inside Suspense, so the frame around the page shows at
  // once and every link to a job shares one prefetch.
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TrackContent params={params} />
    </Suspense>
  );
}

/** Sample content from the design: replace with data. */
async function TrackContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();

  return (
    <>
      <header className="mobile__header">
        <span className="muted">Gator Grease</span>
        <h1>Luis is on the way</h1>
        <span className="muted">Palm Diner, grease trap cleaning today</span>
      </header>
      <main className="mobile__body gap-10">
        <RouteMap />
        <div className="card stack gap-6">
          <b className="text-xl">Arrives about 10:28 AM</b>
          <ProgressBar value={55} />
          <span className="muted">
            9 minutes away. This page follows the truck by itself.
          </span>
        </div>
        <div className="card row" style={{ flexWrap: "nowrap" }}>
          <Avatar>LR</Avatar>
          <div className="grow">
            <b>Luis Ramos</b>
            <span className="subline" style={{ fontSize: 13 }}>
              Technician, Truck 1
            </span>
          </div>
          <Button variant="secondary">
            <Icon name="phone" /> Call
          </Button>
        </div>
        <div className="card stack gap-4">
          <span className="label">Before Luis arrives</span>
          <span>
            Keep the back door on the alley clear. The visit takes about 1 hour.
          </span>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          Sent by text and email when Luis tapped On my way. Tracking stops when
          he arrives.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.customer.portal} variant="secondary" block>
          Open my portal
        </Button>
      </footer>
    </>
  );
}
