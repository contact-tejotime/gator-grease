import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  Button,
  EmptyState,
  Filter,
  Grid,
  Icon,
  PageHead,
  PageSkeleton,
  Pill,
  Tab,
  Tabs,
} from "@/components/ui";
import { apiGet } from "@/lib/api";
import {
  BOOKING_WORDS,
  CONTRACT_VIEWS,
  contractTone,
  type ContractList,
  type DueVisits,
} from "@/lib/contracts";
import { date, money, number, plural, wholeMoney } from "@/lib/format";
import { FREQUENCIES, type Frequency } from "@/lib/jobs";
import { one, pick, withQuery } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Contracts" };

/** Office 5. Contracts and recurring jobs. */
export default function ContractsPage(props: PageProps<"/contracts">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Contracts {...props} />
    </Suspense>
  );
}

async function Contracts({ searchParams }: PageProps<"/contracts">) {
  const search = await searchParams;
  const view = one(search.view) ?? "all";
  const [list, due] = await Promise.all([
    apiGet<ContractList>(
      `/contracts${pick(search, ["view", "frequency", "customer"])}`,
    ),
    apiGet<DueVisits>("/contracts/due"),
  ]);
  const customer = one(search.customer);
  return (
    <>
      <PageHead
        title="Contracts"
        detail="Recurring cleanings, their prices and renewals"
      >
        <Button href={routes.newContract}>
          <Icon name="plus" /> New recurring job
        </Button>
      </PageHead>
      <Grid min={160}>
        <div className="card stat">
          <small>Active contracts</small>
          <b>{number(list.totals.active)}</b>
          <small>
            {list.counts.not_signed > 0 &&
              `${plural(list.counts.not_signed, "contract")} not signed yet`}
          </small>
        </div>
        <div className="card stat">
          <small>Yearly value</small>
          <b>{wholeMoney(list.totals.yearlyCents)}</b>
          <small>Active contracts, tax not included</small>
        </div>
        <div className="card stat">
          <small>Visits due in 14 days</small>
          <b>{number(list.totals.dueSoon)}</b>
          <small>
            {list.counts.missed_service > 0
              ? `${number(list.counts.missed_service)} overdue`
              : "None overdue"}
          </small>
        </div>
        <div className="card stat">
          <small>Renewals in 60 days</small>
          <b>{number(list.totals.renewalsSoon)}</b>
          <small>Prices go up at renewal where agreed</small>
        </div>
      </Grid>
      <Tabs label="Contract views">
        {(Object.keys(CONTRACT_VIEWS) as (keyof typeof CONTRACT_VIEWS)[]).map(
          (name) => (
            <Tab
              key={name}
              href={withQuery(routes.contracts, search, {
                view: name === "all" ? null : name,
              })}
              active={view === name}
              count={list.counts[name] ?? 0}
            >
              {CONTRACT_VIEWS[name]}
            </Tab>
          ),
        )}
      </Tabs>
      <div className="row">
        <Filter
          name="frequency"
          label="How often"
          options={[
            ["", "any"],
            ...(Object.keys(FREQUENCIES) as Frequency[]).map(
              (name): [string, string] => [name, FREQUENCIES[name]],
            ),
          ]}
        />
        {customer && (
          <Link href={withQuery(routes.contracts, search, { customer: null })}>
            One customer: show all
          </Link>
        )}
      </div>
      <div className="split">
        <div className="stack split__main">
          <div className="card card--flush">
            {list.contracts.length === 0 ? (
              <EmptyState title="No contracts here">
                {list.counts.all === 0
                  ? "Make the first one from an accepted repeat quote, or with New recurring job."
                  : "Try another tab."}
              </EmptyState>
            ) : (
              <table className="table table--cards">
                <thead>
                  <tr>
                    <th scope="col">Location</th>
                    <th scope="col">How often</th>
                    <th scope="col">Next visit</th>
                    <th scope="col">Renews</th>
                    <th className="num" scope="col">
                      Per visit
                    </th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {list.contracts.map((contract) => (
                    <tr key={contract.id}>
                      <td>
                        <Link href={routes.contract(contract.id)}>
                          {contract.location}
                        </Link>
                        <span className="subline">
                          {contract.customer !== contract.location &&
                            `${contract.customer}, `}
                          {contract.city}
                          {contract.technician && `, ${contract.technician}`}
                        </span>
                      </td>
                      <td data-label="How often">
                        {contract.frequencyLabel}
                        <span className="subline">
                          {BOOKING_WORDS[contract.booking]}
                        </span>
                      </td>
                      <td data-label="Next visit">
                        {contract.status === "ended"
                          ? "Ended"
                          : date(contract.nextVisitOn, { year: undefined })}
                        {contract.daysLate > 0 && (
                          <span className="subline">
                            {plural(contract.daysLate, "day")} late
                          </span>
                        )}
                      </td>
                      <td data-label="Renews">
                        {date(contract.renewsOn, { year: undefined })}
                        {contract.yearlyIncreasePercent > 0 && (
                          <span className="subline">
                            +{contract.yearlyIncreasePercent}% then
                          </span>
                        )}
                      </td>
                      <td className="num" data-label="Per visit">
                        {money(contract.priceCents)}
                        <span className="subline">
                          {wholeMoney(contract.yearlyCents)} a year
                        </span>
                      </td>
                      <td data-label="Status">
                        <Pill tone={contractTone(contract.status)}>
                          {contract.statusLabel}
                        </Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <div className="stack split__side">
          <div className="card card--flush">
            <div className="card__header">
              <h2>Visits due by city</h2>
              <span className="muted">
                Until {date(due.until, { year: undefined })}
              </span>
            </div>
            {due.total === 0 ? (
              <div className="card__body">
                <p className="muted">
                  No contract visit is due in the next two weeks that is not
                  already a job.
                </p>
              </div>
            ) : (
              due.cities.map((group) => (
                <div className="card__body" key={group.city}>
                  <span className="label">
                    {group.city}, {plural(group.visits.length, "visit")}
                  </span>
                  {group.visits.map((visit) => (
                    <div className="spread" key={visit.contractId}>
                      <span>
                        <Link href={routes.contract(visit.contractId)}>
                          {visit.location}
                        </Link>
                        <span className="subline">
                          {visit.frequencyLabel}
                          {visit.technician && `, ${visit.technician}`}
                        </span>
                      </span>
                      <span
                        className={visit.daysLate > 0 ? "text-red" : undefined}
                      >
                        {visit.daysLate > 0
                          ? `${plural(visit.daysLate, "day")} late`
                          : date(visit.dueOn, { year: undefined })}
                      </span>
                    </div>
                  ))}
                </div>
              ))
            )}
            <div className="card__footer">
              <span className="muted">
                Flexible contracts become a work order when due. Fixed dates
                book themselves.
              </span>
              <Link href={routes.dispatch}>Dispatch</Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
