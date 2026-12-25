import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ReleaseReport } from "@/components/dashboard/ReleaseReport";
import {
  Avatar,
  Button,
  Grid,
  PageSkeleton,
  Pill,
  ProgressBar,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import {
  dayNotes,
  greeting,
  jobsWords,
  loadWords,
  needWords,
  PERIOD_LABEL,
  PERIOD_WORDS,
  PERIODS,
  ROAD_PILL,
  roadWords,
  type Dashboard,
  type NeedsYou,
  type Period,
} from "@/lib/dashboard";
import {
  date,
  firstName,
  money,
  number,
  plural,
  wholeMoney,
} from "@/lib/format";
import { STATE_TONE } from "@/lib/invoices";
import { one } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Dashboard" };

/** Office 1. What happens today, the money, and what waits for the office. */
export default function DashboardPage(props: PageProps<"/">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent {...props} />
    </Suspense>
  );
}

async function DashboardContent({ searchParams }: PageProps<"/">) {
  const chosen = one((await searchParams).period);
  const period: Period = PERIODS.includes(chosen as Period)
    ? (chosen as Period)
    : "today";
  const [user, board, needs] = await Promise.all([
    getCurrentUser(),
    apiGet<Dashboard>(
      period === "today" ? "/dashboard" : `/dashboard?period=${period}`,
    ),
    apiGet<NeedsYou>("/dashboard/needs-you"),
  ]);
  const { timeZone } = board;
  const words = PERIOD_WORDS[period];
  const totalsWords = PERIOD_WORDS[board.totalsPeriod];
  return (
    <>
      <div className="spread">
        <div>
          <p className="muted">
            {date(board.today, { weekday: "long", month: "long" }).replace(
              ",",
              "",
            )}
          </p>
          <h1>
            {greeting(timeZone)}, {firstName(user.name)}
          </h1>
        </div>
        <Segmented label="Period">
          {PERIODS.map((name) => (
            <SegmentedOption
              key={name}
              href={routes.dashboard(name)}
              active={name === period}
            >
              {PERIOD_LABEL[name]}
            </SegmentedOption>
          ))}
        </Segmented>
      </div>

      <Grid min={150}>
        <div className="card stat">
          <span className="label">Jobs {words}</span>
          <b>{number(board.jobs.total)}</b>
          <small>{jobsWords(board.jobs)}</small>
        </div>
        <div className="card stat">
          <span className="label">Unpaid invoices</span>
          <b>{wholeMoney(board.unpaid.cents)}</b>
          <small>
            {board.unpaid.overdueCents > 0
              ? `${money(board.unpaid.overdueCents)} is overdue`
              : board.unpaid.count > 0
                ? "Nothing overdue"
                : "Every invoice is paid"}
          </small>
        </div>
        <div className="card stat">
          <span className="label">Revenue {totalsWords}</span>
          <b>{wholeMoney(board.revenue.cents)}</b>
          <small>
            {board.revenue.jobs > 0 && board.revenue.averageCents !== null
              ? `${plural(board.revenue.jobs, "job")}, ${wholeMoney(board.revenue.averageCents)} average`
              : `No invoices sent ${totalsWords}`}
          </small>
        </div>
        <div className="card stat">
          <span className="label">Gallons {totalsWords}</span>
          <b>{number(board.gallons.gallons)}</b>
          <small>{number(board.gallons.onTrucks)} on the trucks now</small>
        </div>
        <div className="card stat">
          <span className="label">Recurring value</span>
          <b>{wholeMoney(board.recurring.yearlyCents)}</b>
          <small>
            per year, {plural(board.recurring.contracts, "contract")}
          </small>
        </div>
      </Grid>

      <Grid min={400} align="start">
        <NeedsYouCard needs={needs} />
        <div className="stack">
          <RoadCard board={board} />
          <OwedCard board={board} />
        </div>
      </Grid>

      <WeekCard board={board} />
    </>
  );
}

function NeedsYouCard({ needs }: { needs: NeedsYou }) {
  const { items, timeZone } = needs;
  return (
    <section className="card card--flush" aria-labelledby="needs-you">
      <div className="card__header">
        <h2 id="needs-you">Needs you today</h2>
        {items.length > 0 ? (
          <Pill tone="amber">{plural(items.length, "item")}</Pill>
        ) : (
          <Pill tone="green">All clear</Pill>
        )}
      </div>
      {items.length === 0 && (
        <div className="card__body muted">
          Nothing waits for the office: invoices are paid or not due, manifests
          are sent, and every job has a time.
        </div>
      )}
      {items.map((item) => {
        const line = needWords(item, timeZone);
        return (
          <div key={item.kind} className="list-row list-row--nowrap">
            <div className="grow">
              <b>{line.title}</b>
              <span className="subline">{line.detail}</span>
            </div>
            {"href" in line.action ? (
              <Button href={line.action.href} variant="secondary">
                {line.action.label}
              </Button>
            ) : (
              <ReleaseReport
                invoiceId={line.action.release.invoiceId}
                then={line.action.release.then}
              >
                {line.action.label}
              </ReleaseReport>
            )}
          </div>
        );
      })}
    </section>
  );
}

function RoadCard({ board }: { board: Dashboard }) {
  return (
    <section className="card card--flush" aria-labelledby="on-the-road">
      <div className="card__header">
        <h2 id="on-the-road">On the road now</h2>
        <Link href={routes.dispatch}>Open dispatch board</Link>
      </div>
      <div className="card__body">
        {board.road.length === 0 && (
          <p className="muted">
            No trucks yet. Add them in{" "}
            <Link href={routes.settingsTab("trucks")}>Settings</Link>.
          </p>
        )}
        {board.road.map((truck, index) => {
          const pill = ROAD_PILL[truck.state];
          return (
            <div
              key={truck.truckId}
              className={index > 0 ? "stack rule-top rule-top--soft" : "stack"}
            >
              <div className="row">
                <Avatar tone={index % 2 === 1 ? "blue" : "green"}>
                  {truck.technician?.initials ?? "–"}
                </Avatar>
                <div style={{ flex: "1 1 150px" }}>
                  <b>
                    {truck.technician
                      ? `${firstName(truck.technician.name)}, ${truck.truck}`
                      : truck.truck}
                  </b>
                  <span className="subline">
                    {roadWords(truck, board.timeZone)}
                  </span>
                </div>
                <Pill tone={pill.tone}>{pill.label}</Pill>
              </div>
              <ProgressBar
                value={
                  truck.capacityGallons > 0
                    ? (truck.onBoardGallons / truck.capacityGallons) * 100
                    : 0
                }
              />
              <span className="muted">{loadWords(truck)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function OwedCard({ board }: { board: Dashboard }) {
  const { invoices, more } = board.owed;
  return (
    <section className="card card--flush" aria-labelledby="who-owes">
      <div className="card__header">
        <h2 id="who-owes">Who owes you</h2>
        <Link href={routes.invoices}>All invoices</Link>
      </div>
      {invoices.length === 0 && (
        <div className="card__body muted">Nobody owes you anything.</div>
      )}
      {invoices.map((invoice) => (
        <div key={invoice.id} className="list-row owed-row">
          <Link href={routes.invoice(invoice.id)}>
            {invoice.customer}, {invoice.label}
          </Link>
          <Pill tone={STATE_TONE[invoice.state]}>{invoice.stateText}</Pill>
          <b>{money(invoice.balanceCents)}</b>
        </div>
      ))}
      {more.count > 0 && (
        <div className="list-row">
          <span className="muted">
            {plural(more.count, "more invoice")}
            {more.overdueCount === 0
              ? " not yet due"
              : more.overdueCount === more.count
                ? " overdue"
                : `, ${number(more.overdueCount)} overdue`}
          </span>
          <b>{money(more.cents)}</b>
        </div>
      )}
    </section>
  );
}

function WeekCard({ board }: { board: Dashboard }) {
  const full = board.fullLoadGallons;
  return (
    <section className="card stack" aria-labelledby="this-week">
      <div className="spread">
        <h2 id="this-week">This week</h2>
        <Link href={routes.dispatchAt(board.today, "week")}>Plan the week</Link>
      </div>
      <Grid min={130}>
        {board.week.map((day) => {
          const label = date(day.date, {
            weekday: "short",
            month: undefined,
            year: undefined,
          }).replace(",", "");
          const gallons =
            day.when === "past"
              ? day.collectedGallons
              : day.collectedGallons + day.plannedGallons;
          const closed = day.closedReason !== null && day.visits === 0;
          return (
            <div
              key={day.date}
              className={
                day.when === "today"
                  ? "stack day-tile is-today"
                  : "stack day-tile"
              }
            >
              <span className="label">
                {label}
                {day.when === "today" && ", today"}
              </span>
              <b>{closed ? "Closed" : plural(day.visits, "job")}</b>
              <ProgressBar value={full > 0 ? (gallons / full) * 100 : 0} />
              {dayNotes(day).map((note) => (
                <span key={note} className="subline">
                  {note}
                </span>
              ))}
            </div>
          );
        })}
      </Grid>
      <span className="muted">
        {full > 0
          ? `The bar shows gallons against one full load of every truck, ${number(full)} gallons.`
          : "Add the trucks in Settings to see how full each day is."}
      </span>
    </section>
  );
}
