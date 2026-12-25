import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  DisposalFacts,
  GapPill,
  LoadFill,
  PickupTable,
} from "@/components/loads/LoadParts";
import { OpenLoad } from "@/components/loads/OpenLoad";
import {
  Button,
  EmptyState,
  Grid,
  PageHead,
  PageSkeleton,
  Pill,
  Tab,
  Tabs,
} from "@/components/ui";
import { apiGet } from "@/lib/api";
import { date, number } from "@/lib/format";
import {
  deadlineOf,
  LOAD_STATUS,
  MANIFEST_STATUS,
  type LoadsAnswer,
  type ManifestRow,
} from "@/lib/loads";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Truck loads" };

const VIEWS = { to_send: "To send", sent: "Sent", all: "All" } as const;
type View = keyof typeof VIEWS;

/** Office 10. Truck loads and disposal, and the manifests to send. */
export default function LoadsPage(props: PageProps<"/loads">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Loads {...props} />
    </Suspense>
  );
}

async function Loads({ searchParams }: PageProps<"/loads">) {
  const chosen = one((await searchParams).view);
  const view: View = chosen && chosen in VIEWS ? (chosen as View) : "to_send";
  const [loads, list] = await Promise.all([
    apiGet<LoadsAnswer>("/loads"),
    apiGet<{ manifests: ManifestRow[] }>(`/manifests?view=${view}`),
  ]);
  const empty = loads.trucks.filter((truck) => !truck.openLoad);
  return (
    <>
      <PageHead
        title="Truck loads and disposal"
        detail="Gallons collected, gallons disposed and manifests"
      >
        <OpenLoad trucks={empty} />
      </PageHead>
      <Grid min={320} align="start">
        {loads.trucks.map((truck) =>
          truck.openLoad ? (
            <div className="card stack" key={truck.id}>
              <div className="spread">
                <h2>
                  <Link href={routes.load(truck.openLoad.id)}>
                    Load {truck.openLoad.label}
                  </Link>
                  , {truck.name}
                </h2>
                <Pill tone="blue">Open</Pill>
              </div>
              <LoadFill load={truck.openLoad} />
              <PickupTable load={truck.openLoad} />
            </div>
          ) : (
            <div className="card stack" key={truck.id}>
              <div className="spread">
                <h2>{truck.name}</h2>
                <Pill tone="neutral">Empty</Pill>
              </div>
              <p className="muted">
                No open load. The next completed job opens one by itself.{" "}
                {number(truck.capacityGallons)} gallons of room.
              </p>
            </div>
          ),
        )}
        {loads.toClose.map((load) => (
          <div className="card stack" key={load.id}>
            <div className="spread">
              <h2>Disposal report: Load {load.label}</h2>
              <GapPill load={load} />
            </div>
            <DisposalFacts load={load} />
            <Button href={routes.load(load.id)}>Review and close load</Button>
          </div>
        ))}
      </Grid>
      {loads.trucks.length === 0 && (
        <div className="card">
          <EmptyState title="No trucks yet">
            Add the trucks in Settings. Each completed job then puts its gallons
            on its truck&apos;s load.
          </EmptyState>
        </div>
      )}

      <div className="card card--flush">
        <div className="card__header">
          <h2>Grease waste manifests</h2>
          <span className="muted">
            Send the completed manifest to the restaurant, the county and the
            city within 30 days of the disposal
          </span>
        </div>
        <div style={{ padding: "0 16px" }}>
          <Tabs label="Manifest views">
            {(Object.keys(VIEWS) as View[]).map((name) => (
              <Tab
                key={name}
                href={
                  name === "to_send" ? routes.loads : routes.loadsView(name)
                }
                active={view === name}
              >
                {VIEWS[name]}
              </Tab>
            ))}
          </Tabs>
        </div>
        {list.manifests.length === 0 ? (
          <EmptyState title="No manifests here">
            {view === "to_send"
              ? "Every manifest is sent. A completed job makes the next one."
              : "Try another tab."}
          </EmptyState>
        ) : (
          <table className="table table--cards">
            <thead>
              <tr>
                <th scope="col">Manifest</th>
                <th scope="col">Restaurant</th>
                <th scope="col">County</th>
                <th scope="col">Removed</th>
                <th scope="col">Load</th>
                <th scope="col">Disposal part</th>
                <th scope="col">Deadline</th>
              </tr>
            </thead>
            <tbody>
              {list.manifests.map((row) => {
                const deadline = deadlineOf(row);
                const part =
                  row.status === "waiting_for_disposal"
                    ? MANIFEST_STATUS.waiting_for_disposal
                    : { label: "Signed", tone: "green" as const };
                return (
                  <tr key={row.id}>
                    <td>
                      <Link href={routes.manifest(row.id)}>{row.label}</Link>
                      <span className="subline">
                        <Link href={routes.job(row.job.id)}>
                          Job {row.job.number}
                        </Link>
                      </span>
                    </td>
                    <td data-label="Restaurant">{row.place}</td>
                    <td data-label="County">{row.county}</td>
                    <td data-label="Removed">{date(row.removedOn)}</td>
                    <td data-label="Load">
                      {row.load ? (
                        <Link href={routes.load(row.load.id)}>
                          {row.load.label}
                        </Link>
                      ) : (
                        "None"
                      )}
                    </td>
                    <td data-label="Disposal part">
                      <Pill tone={part.tone}>{part.label}</Pill>
                    </td>
                    <td data-label="Deadline">
                      {row.status === "waiting_for_disposal" ? (
                        <span className="muted">Starts at the disposal</span>
                      ) : (
                        <Pill tone={deadline.tone}>{deadline.label}</Pill>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted">
        The manifest is filled in from the company, the job, the service report
        and the disposal report. Its deadline does not wait for payment.
      </p>

      {loads.closed.length > 0 && (
        <div className="card card--flush">
          <div className="card__header">
            <h2>Closed loads</h2>
            <span className="muted">The last 20</span>
          </div>
          <table className="table table--cards">
            <thead>
              <tr>
                <th scope="col">Load</th>
                <th scope="col">Truck</th>
                <th scope="col">Emptied</th>
                <th className="num" scope="col">
                  Collected
                </th>
                <th className="num" scope="col">
                  Received
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {loads.closed.map((load) => (
                <tr key={load.id}>
                  <td>
                    <Link href={routes.load(load.id)}>{load.label}</Link>
                    {load.closeNote && (
                      <span className="subline">{load.closeNote}</span>
                    )}
                  </td>
                  <td data-label="Truck">{load.truck.name}</td>
                  <td data-label="Emptied">
                    {load.disposal?.disposedOn
                      ? date(load.disposal.disposedOn)
                      : "Not recorded"}
                  </td>
                  <td className="num" data-label="Collected">
                    {number(load.collectedGallons)}
                  </td>
                  <td className="num" data-label="Received">
                    {load.disposal?.gallonsReceived === null ||
                    load.disposal?.gallonsReceived === undefined
                      ? "Not recorded"
                      : number(load.disposal.gallonsReceived)}
                  </td>
                  <td data-label="Status">
                    <Pill tone={LOAD_STATUS[load.status].tone}>
                      {LOAD_STATUS[load.status].label}
                    </Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
