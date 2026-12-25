import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SendManifest } from "@/components/loads/SendManifest";
import {
  Grid,
  Notice,
  PageHead,
  PageSkeleton,
  Pill,
  Step,
} from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import { date, dateTime, number } from "@/lib/format";
import { REPORT_STATUS } from "@/lib/forms";
import {
  deadlineOf,
  fixLink,
  type ManifestAnswer,
  type MissingItem,
} from "@/lib/loads";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Manifest" };

/** Office 11. The state's grease waste manifest of one job. */
export default function ManifestPage(props: PageProps<"/manifests/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ManifestContent {...props} />
    </Suspense>
  );
}

const PART_TITLES: Record<MissingItem["part"], string> = {
  A: "A. Hauler",
  B: "B. Originator",
  C: "C. Disposal facility",
  send: "Sending",
};

async function ManifestContent({ params }: PageProps<"/manifests/[id]">) {
  const { id } = await params;
  const [user, answer] = await Promise.all([
    getCurrentUser(),
    apiGet<ManifestAnswer>(`/manifests/${id}`),
  ]);
  const zone = user.company.timeZone;
  const { manifest, printed, missing, job, rule, report } = answer;
  const { hauler, originator, disposal } = printed;
  const sent = manifest.status === "sent";
  const waiting = manifest.status === "waiting_for_disposal";
  const partMissing = (part: MissingItem["part"]) =>
    missing.some((item) => item.part === part);
  const deadline = deadlineOf(manifest);
  const links = {
    jobId: job.id,
    customerId: job.customerId,
    locationId: job.locationId,
    loadId: manifest.load?.id ?? null,
  };
  const years = `${rule.yearsKept} year${rule.yearsKept === 1 ? "" : "s"}`;
  return (
    <>
      <PageHead
        title={`Grease waste manifest ${manifest.label}`}
        trail={[{ label: "Truck loads", href: routes.loads }]}
        detail={
          <>
            <Link href={routes.job(job.id)}>Job {job.number}</Link>, {job.place}
            . Filled in from the company, the job, the service report and the
            disposal report.
          </>
        }
      >
        <a
          className="btn btn--secondary"
          href={routes.manifestPdf(manifest.id)}
        >
          {sent ? "Download PDF" : "Download draft PDF"}
        </a>
        {!sent && (
          <SendManifest
            manifest={answer}
            blocked={waiting || missing.some((item) => item.part !== "send")}
          />
        )}
      </PageHead>
      <div className="row">
        <Step state={partMissing("A") ? "current" : "done"}>A. Hauler</Step>
        <Step state={partMissing("B") ? "current" : "done"}>
          B. Originator signed on site
        </Step>
        <Step
          state={waiting ? "current" : partMissing("C") ? "current" : "done"}
        >
          {waiting ? "C. Waiting for disposal" : "C. Disposal facility signed"}
        </Step>
        <Step state={sent ? "done" : waiting ? "todo" : "current"}>
          {sent
            ? `Sent ${manifest.sentAt ? date(manifest.sentAt.slice(0, 10), { year: undefined }) : ""}`
            : waiting
              ? `Send within ${rule.days} days of disposal`
              : `Send within ${rule.days} days: ${deadline.label.toLowerCase()}`}
        </Step>
        <Step state={sent ? "current" : "todo"}>
          {manifest.keepUntil
            ? `Keep on file until ${date(manifest.keepUntil)}`
            : `Keep on file ${years}`}
        </Step>
      </div>

      {sent && (
        <Notice tone="success">
          {manifest.sentHow === "hand"
            ? "Marked as delivered by hand"
            : "Emailed to the restaurant, the county and the city"}
          {manifest.sentToCountyAt &&
            ` on ${dateTime(manifest.sentToCountyAt, zone)}`}
          {manifest.sentBy && ` by ${manifest.sentBy}`}. The PDF is kept as it
          was sent.
        </Notice>
      )}
      {!sent && missing.length > 0 && (
        <div className="card stack">
          <h2>Before it can be sent</h2>
          <p className="muted">
            The state asks for these. Fix them where they are kept: the manifest
            fills in again by itself.
          </p>
          <div className="stack">
            {groupsOf(missing).map((group) => {
              const link = fixLink(group.fix, links);
              return (
                <div key={`${group.part}-${group.fix}`}>
                  <div className="spread">
                    <b>{PART_TITLES[group.part]}</b>
                    <Link href={link.href}>{link.label}</Link>
                  </div>
                  <ul className="plain-list">
                    {group.texts.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Grid min={300} align="start">
        <div className="card stack">
          <h2>A. Hauler</h2>
          <Grid columns={2}>
            <Fact label="Company">{hauler.company}</Fact>
            <Fact label="License number">{hauler.licenseNumber}</Fact>
            <Fact label="Driver">{hauler.driverName}</Fact>
            <Fact label="Date of removal">{date(hauler.removalDate)}</Fact>
            <Fact label="Truck capacity">
              {hauler.truckCapacityGallons === null
                ? ""
                : `${number(hauler.truckCapacityGallons)} gallons`}
            </Fact>
            <Fact label="Tanks 1 to 4">
              {hauler.tankGallons
                .filter((size) => size !== null)
                .map((size) => number(size ?? 0))
                .join(" + ")}
            </Fact>
          </Grid>
          <p className="muted">
            Company details and the truck&apos;s tank sizes print by themselves.
            Only the driver and the dates change.
          </p>
        </div>
        <div className="card stack">
          <h2>B. Originator</h2>
          <Grid columns={2}>
            <Fact label="Restaurant">{originator.name}</Fact>
            <Fact label="County">{originator.county}</Fact>
            <Fact label="During business hours">
              {originator.duringBusinessHours ? "Yes" : "No"}
            </Fact>
            <Fact label="Receptacle">
              {[
                originator.receptacle.interceptor && "Grease interceptor",
                originator.receptacle.trap && "Grease trap",
                originator.receptacle.outside && "outside",
                originator.receptacle.inside && "inside",
              ]
                .filter(Boolean)
                .join(", ")}
            </Fact>
            <Fact label="Trap condition">{originator.trapCondition}</Fact>
            <Fact label="Removed">
              {originator.trapGallons
                .map((value, index) =>
                  value ? `Trap ${index + 1}: ${value} gal` : null,
                )
                .filter(Boolean)
                .join(". ")}
            </Fact>
          </Grid>
          <div className="row">
            <Pill tone={printed.signatures.hauler ? "green" : "amber"}>
              {printed.signatures.hauler
                ? "Hauler signed"
                : "Hauler not signed"}
            </Pill>
            <Pill
              tone={
                printed.signatures.originator
                  ? "green"
                  : originator.duringBusinessHours
                    ? "amber"
                    : "neutral"
              }
            >
              {printed.signatures.originator
                ? "Restaurant signed, copy left on site"
                : originator.duringBusinessHours
                  ? "Restaurant not signed"
                  : "Closed: no restaurant signature"}
            </Pill>
          </div>
        </div>
        <div className="card stack">
          <h2>C. Disposal facility</h2>
          {disposal ? (
            <Grid columns={2}>
              <Fact label="Facility">{disposal.facility}</Fact>
              <Fact label="Date of disposal">{date(disposal.disposedOn)}</Fact>
              <Fact label="Total received">
                {number(disposal.gallonsReceived)} gallons
                {manifest.load && `, load ${manifest.load.label}`}
              </Fact>
              <Fact label="Permitted">{disposal.certified ? "Yes" : "No"}</Fact>
              <Fact label="Ticket number">{disposal.ticketNumber}</Fact>
              <Fact label="Signatures">
                {[
                  printed.signatures.disposalHauler && "Hauler",
                  printed.signatures.operator && "operator",
                ]
                  .filter(Boolean)
                  .join(" and ") || "None yet"}
              </Fact>
            </Grid>
          ) : (
            <p className="muted">
              Filled in when the truck is emptied: the technician records the
              disposal run with the ticket and both signatures.
            </p>
          )}
          <p className="muted">
            Comes from the{" "}
            {manifest.load ? (
              <Link href={routes.load(manifest.load.id)}>disposal report</Link>
            ) : (
              "disposal report"
            )}{" "}
            for the truckload.
          </p>
        </div>
      </Grid>

      <div className="card stack">
        <div className="spread">
          <h2>Service report for the customer, job {job.number}</h2>
          {report && (
            <Pill tone={REPORT_STATUS[report.status].tone}>
              {REPORT_STATUS[report.status].label}
            </Pill>
          )}
        </div>
        <p>
          {job.place}, {date(manifest.removedOn)}
          {report?.totalGallons !== null &&
            report?.totalGallons !== undefined &&
            `. ${number(report.totalGallons)} gallons removed`}
          {report?.result && `. ${report.result}`}.
        </p>
        <p className="muted">
          The branded service report goes to the customer once the invoice is
          paid. The manifest is a separate document and never waits for payment.{" "}
          <Link href={routes.jobTab(job.id, "report")}>Open the report</Link>
        </p>
      </div>
    </>
  );
}

/** The missing items, one group for each place they are fixed in. */
function groupsOf(missing: MissingItem[]) {
  const groups = new Map<
    string,
    Pick<MissingItem, "part" | "fix"> & { texts: string[] }
  >();
  for (const item of missing) {
    const key = `${item.part}-${item.fix}`;
    const group = groups.get(key) ?? {
      part: item.part,
      fix: item.fix,
      texts: [],
    };
    group.texts.push(item.text);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <p>
      <span className="label">{label}</span>
      <br />
      {children || <span className="muted">Missing</span>}
    </p>
  );
}
