import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AgreementCard } from "@/components/contracts/AgreementCard";
import {
  ContractActions,
  ContractLines,
} from "@/components/contracts/ContractActions";
import {
  EmptyState,
  Notice,
  PageHead,
  PageSkeleton,
  Pill,
} from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import { BOOKING_WORDS, contractTone, type Contract } from "@/lib/contracts";
import {
  date,
  dateTime,
  money,
  number,
  plural,
  wholeMoney,
} from "@/lib/format";
import { durationLabel, JOB_STATUS, type JobStatus } from "@/lib/jobs";
import { routes } from "@/lib/routes";
import { clockLabel } from "@/lib/scheduling";
import type { StaffMember } from "@/lib/staff";

export const metadata: Metadata = { title: "Contract" };

type Props = PageProps<"/contracts/[id]">;

/** Office 5b. One contract. */
export default function ContractPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ContractContent {...props} />
    </Suspense>
  );
}

async function ContractContent({ params }: Props) {
  const { id } = await params;
  const [contract, { staff }, user] = await Promise.all([
    apiGet<Contract>(`/contracts/${encodeURIComponent(id)}`),
    apiGet<{ staff: StaffMember[] }>("/staff"),
    getCurrentUser(),
  ]);
  const ended = contract.status === "ended";
  return (
    <>
      <PageHead
        title={
          <span className="row">
            {contract.location}, {contract.frequencyLabel.toLowerCase()}
            <Pill tone={contractTone(contract.status)}>
              {contract.statusLabel}
            </Pill>
          </span>
        }
        trail={[{ label: "Contracts", href: routes.contracts }]}
        detail={
          <>
            <Link href={routes.customer(contract.customerId)}>
              {contract.customer}
            </Link>
            ,{" "}
            <Link href={routes.location(contract.locationId)}>
              {contract.address}, {contract.city}
            </Link>
            . {BOOKING_WORDS[contract.booking]} at{" "}
            {clockLabel(contract.visitTime)},{" "}
            {durationLabel(contract.durationMinutes)}.{" "}
            {contract.technician
              ? `With ${contract.technician}.`
              : "Any technician."}
          </>
        }
      >
        <ContractActions
          contract={contract}
          technicians={staff.filter(
            (person) =>
              person.roles.includes("technician") && person.status === "active",
          )}
          isOwner={user.roles.includes("owner")}
        />
      </PageHead>
      {contract.status === "not_signed" && (
        <Notice>
          Not signed yet. Upload the signed agreement, or set the date it was
          signed, and the contract counts as active.
        </Notice>
      )}
      {contract.status === "cancel_requested" && (
        <Notice tone="error">
          The customer asked to cancel
          {contract.cancelRequestedAt &&
            ` on ${date(contract.cancelRequestedAt.slice(0, 10))}`}
          .{contract.cancelNote && ` “${contract.cancelNote}”`} The visits go on
          until the owner ends the contract.
        </Notice>
      )}
      {ended && (
        <Notice>
          This contract ended
          {contract.endedAt && ` on ${date(contract.endedAt.slice(0, 10))}`}.
          {contract.endedReason && ` ${contract.endedReason}`}
        </Notice>
      )}
      {contract.status === "missed_service" && (
        <Notice tone="error">
          The visit of {date(contract.nextVisitOn)} is{" "}
          {plural(contract.daysLate, "day")} late and has no booking.{" "}
          <Link href={routes.dispatch}>Book it on the dispatch board</Link>.
        </Notice>
      )}
      <div className="split">
        <div className="stack split__main">
          <ContractLines contract={contract} />
          <div className="card card--flush">
            <div className="card__header">
              <h2>Visits</h2>
              <span className="muted">
                {plural(contract.visits.length, "job")} so far
              </span>
            </div>
            {contract.visits.length === 0 ? (
              <EmptyState title="No visit yet">
                The first job appears when the first visit is due.
              </EmptyState>
            ) : (
              <table className="table table--cards">
                <thead>
                  <tr>
                    <th scope="col">Job</th>
                    <th scope="col">When</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {contract.visits.map((visit) => {
                    const status = JOB_STATUS[visit.status as JobStatus];
                    return (
                      <tr key={visit.id}>
                        <td>
                          <Link href={routes.job(visit.id)}>
                            <span className="cards-only">Job </span>
                            {visit.number}
                          </Link>
                        </td>
                        <td data-label="When">
                          {visit.startsAt
                            ? dateTime(visit.startsAt, contract.timeZone)
                            : visit.closedAt
                              ? dateTime(visit.closedAt, contract.timeZone)
                              : "Not booked yet"}
                        </td>
                        <td data-label="Status">
                          <Pill tone={status?.tone ?? "neutral"}>
                            {status?.label ?? visit.status}
                          </Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {!ended && contract.upcoming.length > 0 && (
              <div className="card__footer">
                <span className="muted">
                  Next:{" "}
                  {contract.upcoming
                    .map((day) => date(day, { year: undefined }))
                    .join(", ")}
                  .
                </span>
              </div>
            )}
          </div>
          {contract.notes && (
            <div className="card stack">
              <h2>Notes</h2>
              <p className="pre-line">{contract.notes}</p>
            </div>
          )}
        </div>
        <div className="stack split__side">
          <div className="card stack">
            <h2>Renewal</h2>
            <p>
              Renews on <b>{date(contract.renewsOn)}</b>
              {contract.daysToRenewal >= 0 &&
                !ended &&
                `, in ${plural(contract.daysToRenewal, "day")}`}
              .
            </p>
            <p className="muted">
              {contract.yearlyIncreasePercent > 0
                ? `The price goes up ${contract.yearlyIncreasePercent}% at renewal: ${money(contract.nextPriceCents)} per visit, ${wholeMoney(contract.nextPriceCents * contract.visitsPerYear)} a year.`
                : "No yearly increase is agreed."}{" "}
              Started {date(contract.startsOn)}.
            </p>
            <span className="muted">
              {plural(contract.visitsPerYear, "visit")} a year,{" "}
              {wholeMoney(contract.yearlyCents)} before tax.
            </span>
          </div>
          <AgreementCard contract={contract} />
          <div className="card stack">
            <h2>Template</h2>
            <p>
              {contract.template}.{" "}
              <span className="muted">
                Each visit is a job of this template, with these prices on its
                invoice. About {number(contract.visits.length)} made so far.
              </span>
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
