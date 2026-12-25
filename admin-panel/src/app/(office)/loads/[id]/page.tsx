import type { Metadata } from "next";
import { Suspense } from "react";
import {
  CloseLoad,
  RecordDisposal,
  TicketPhoto,
} from "@/components/loads/LoadActions";
import {
  DisposalFacts,
  GapPill,
  LoadFill,
  PickupTable,
} from "@/components/loads/LoadParts";
import { PageHead, PageSkeleton, Photo, Pill } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import { date, dateTime, localDay, number, plural } from "@/lib/format";
import { LOAD_STATUS, type Facility, type Load } from "@/lib/loads";
import { routes } from "@/lib/routes";
import type { StaffMember } from "@/lib/staff";

export const metadata: Metadata = { title: "Truck load" };

/** One truck load: its pickups, its disposal report, and closing it. */
export default function LoadPage(props: PageProps<"/loads/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LoadContent {...props} />
    </Suspense>
  );
}

async function LoadContent({ params }: PageProps<"/loads/[id]">) {
  const { id } = await params;
  const [user, { load }, { facility }, { staff }] = await Promise.all([
    getCurrentUser(),
    apiGet<{ load: Load }>(`/loads/${id}`),
    apiGet<{ facility: Facility | null }>("/disposal-facility"),
    apiGet<{ staff: StaffMember[] }>("/staff"),
  ]);
  const zone = user.company.timeZone;
  const today = localDay(new Date(), zone);
  const drivers = staff
    .filter(
      (person) =>
        person.roles.includes("technician") && person.status === "active",
    )
    .map((person) => ({ id: person.id, name: person.name }));
  const status = LOAD_STATUS[load.status];
  const disposal = load.disposal;
  const jobs = load.pickups.filter((pickup) => pickup.jobId).length;
  return (
    <>
      <PageHead
        title={`Load ${load.label}, ${load.truck.name}`}
        trail={[{ label: "Truck loads", href: routes.loads }]}
        detail={`Opened ${date(localDay(load.openedAt, zone))}. ${number(load.collectedGallons)} gallons${jobs > 0 ? ` from ${plural(jobs, "job")}` : ""}.`}
      >
        <Pill tone={status.tone}>{status.label}</Pill>
      </PageHead>
      <div className="split">
        <div className="stack split__main">
          <div className="card stack">
            <h2>Pickups</h2>
            {load.status === "open" && <LoadFill load={load} />}
            <PickupTable load={load} />
          </div>
          <div className="card stack">
            <div className="spread">
              <h2>Disposal report</h2>
              <GapPill load={load} />
            </div>
            <DisposalFacts
              load={load}
              facilityCertified={facility?.certified}
            />
            {disposal?.recordedAt && (
              <div className="row">
                <Signature
                  title="Hauler"
                  name={disposal.haulerName}
                  fileId={disposal.haulerSignatureFileId}
                  at={disposal.haulerSignedAt}
                  zone={zone}
                />
                <Signature
                  title="Facility operator"
                  name={disposal.operatorName}
                  fileId={disposal.operatorSignatureFileId}
                  at={disposal.operatorSignedAt}
                  zone={zone}
                />
              </div>
            )}
            {load.status !== "closed" && load.pickups.length > 0 && (
              <div className="row">
                <RecordDisposal load={load} staff={drivers} today={today} />
                <TicketPhoto load={load} />
              </div>
            )}
            {disposal?.recordedAt && (
              <p className="muted">
                Recorded by {disposal.recordedBy ?? "staff"},{" "}
                {dateTime(disposal.recordedAt, zone)}. Disposal reports stay
                inside the company: customers never see them.
              </p>
            )}
          </div>
        </div>
        <div className="stack split__side">
          <div className="card stack">
            <h2>Close the load</h2>
            {load.status === "open" && (
              <p className="muted">
                Collecting. The technician empties the truck on the disposal run
                and records it on their phone; then the office checks the
                gallons here.
              </p>
            )}
            {load.status === "disposed" &&
              (load.signed ? (
                <CloseLoad load={load} />
              ) : (
                <p className="muted">
                  The hauler and the facility operator sign the disposal report
                  on the technician&apos;s phone before the load can close.
                </p>
              ))}
            {load.status === "closed" && (
              <p>
                Closed {load.closedAt && dateTime(load.closedAt, zone)}
                {load.closedBy && ` by ${load.closedBy}`}.
                {load.closeNote && (
                  <span className="subline pre-line">{load.closeNote}</span>
                )}
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function Signature({
  title,
  name,
  fileId,
  at,
  zone,
}: {
  title: string;
  name: string | null;
  fileId: string | null;
  at: string | null;
  zone: string;
}) {
  return (
    <div className="stack gap-6" style={{ flex: "1 1 200px" }}>
      <span className="label">{title}</span>
      {fileId ? (
        <Photo
          fileId={fileId}
          alt={`Signature of ${name ?? title}`}
          width={180}
          height={60}
        />
      ) : (
        <Pill tone="amber">Not signed</Pill>
      )}
      <span className="muted">
        {name ?? "No name"}
        {at && `, ${dateTime(at, zone)}`}
      </span>
    </div>
  );
}
