import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState, Grid, Pill } from "@/components/ui";
import { date, money, number, plural, wholeMoney } from "@/lib/format";
import { STATE_TONE } from "@/lib/invoices";
import {
  AGE_LABEL,
  BUCKET_WORDS,
  bucketLabels,
  compact,
  dollarsAxis,
  hoursLabel,
  niceTicks,
  rangeQuery,
  type BucketSize,
  type GallonsReport,
  type Range,
  type ReceivablesReport,
  type ReportName,
  type RevenueReport,
  type TechnicianReport,
} from "@/lib/reports";
import { routes } from "@/lib/routes";
import { ColumnChart, type ChartColumn } from "./ColumnChart";

/* The four reports: totals first, then the chart, then the rows. */

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: ReactNode;
}) {
  return (
    <div className="card stat">
      <span className="label">{label}</span>
      <b>{value}</b>
      {note && <small>{note}</small>}
    </div>
  );
}

/** The card with the rows of a report, and its file. */
function TableCard({
  title,
  name,
  range,
  empty,
  children,
}: {
  title: string;
  name: ReportName;
  range: Range;
  /** Shown instead of the table when there are no rows. */
  empty: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card card--flush" aria-label={title}>
      <div className="card__header">
        <h2>{title}</h2>
        <a
          className="btn btn--secondary"
          href={routes.reportCsv(name, rangeQuery(range))}
          download
        >
          Download CSV
        </a>
      </div>
      {empty || <div className="table-scroll">{children}</div>}
    </section>
  );
}

/** A column chart, or a short line when there is nothing to draw. */
function ChartCard({
  title,
  columns,
  axis,
  heads,
  nothing,
}: {
  title: string;
  columns: ChartColumn[];
  axis: (value: number) => string;
  heads: [string, string];
  nothing: string;
}) {
  const max = Math.max(0, ...columns.map((column) => column.value));
  return (
    <section className="card stack" aria-label={title}>
      <h2>{title}</h2>
      {max === 0 ? (
        <p className="muted">{nothing}</p>
      ) : (
        <ColumnChart
          title={title}
          columns={columns}
          ticks={niceTicks(max).map((value) => ({ value, label: axis(value) }))}
          heads={heads}
        />
      )}
    </section>
  );
}

const sizeOf = (chart: { size: BucketSize }[]) => chart[0]?.size ?? "day";

const BUCKET_HEAD: Record<BucketSize, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  year: "Year",
};

export function RevenueView({ report }: { report: RevenueReport }) {
  const { totals } = report;
  const size = sizeOf(report.chart);
  const share =
    totals.totalCents > 0
      ? Math.round((totals.paidCents / totals.totalCents) * 100)
      : 0;
  return (
    <>
      <Grid min={150}>
        <Stat
          label="Revenue before tax"
          value={wholeMoney(totals.subtotalCents)}
          note={
            totals.averageCents === null
              ? "No jobs invoiced"
              : `${plural(totals.jobs, "job")}, ${wholeMoney(totals.averageCents)} average`
          }
        />
        <Stat
          label="Invoiced with tax"
          value={wholeMoney(totals.totalCents)}
          note={`${plural(totals.invoices, "invoice")}, ${money(totals.taxCents)} tax`}
        />
        <Stat
          label="Paid"
          value={wholeMoney(totals.paidCents)}
          note={totals.totalCents > 0 ? `${share}% of it` : undefined}
        />
        <Stat label="Still owed" value={wholeMoney(totals.owedCents)} />
      </Grid>
      <ChartCard
        title={`Revenue before tax, by ${BUCKET_WORDS[size]}`}
        columns={report.chart.map((column, index) => {
          const labels = bucketLabels(column, index === 0);
          return {
            key: column.from,
            axis: labels.axis,
            full: labels.full,
            value: column.cents / 100,
            valueText: wholeMoney(column.cents),
          };
        })}
        axis={dollarsAxis}
        heads={[BUCKET_HEAD[size], "Revenue before tax"]}
        nothing="No invoices were sent in these days."
      />
      <TableCard
        title="By customer"
        name="revenue"
        range={report.range}
        empty={
          report.customers.length === 0 && (
            <EmptyState title="No invoices in these days">
              Revenue counts the invoices sent to customers. Drafts and void
              invoices are left out.
            </EmptyState>
          )
        }
      >
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Customer</th>
              <th scope="col" className="num">
                Invoices
              </th>
              <th scope="col" className="num">
                Jobs
              </th>
              <th scope="col" className="num">
                Before tax
              </th>
              <th scope="col" className="num">
                Tax
              </th>
              <th scope="col" className="num">
                Paid
              </th>
              <th scope="col" className="num">
                Owed
              </th>
            </tr>
          </thead>
          <tbody>
            {report.customers.map((row) => (
              <tr key={row.customerId}>
                <td>
                  <Link href={routes.customer(row.customerId)}>
                    {row.customer}
                  </Link>
                </td>
                <td className="num" data-label="Invoices">
                  {number(row.invoices)}
                </td>
                <td className="num" data-label="Jobs">
                  {number(row.jobs)}
                </td>
                <td className="num" data-label="Before tax">
                  {money(row.subtotalCents)}
                </td>
                <td className="num" data-label="Tax">
                  {money(row.taxCents)}
                </td>
                <td className="num" data-label="Paid">
                  {money(row.paidCents)}
                </td>
                <td className="num" data-label="Owed">
                  {money(row.owedCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    </>
  );
}

export function GallonsView({ report }: { report: GallonsReport }) {
  const { totals } = report;
  const size = sizeOf(report.chart);
  const gap = totals.gapGallons;
  return (
    <>
      <Grid min={150}>
        <Stat
          label="Gallons collected"
          value={number(totals.collectedGallons)}
          note={
            totals.averageGallons === null
              ? "No reports signed"
              : `${plural(totals.jobs, "job")}, ${number(totals.averageGallons)} average`
          }
        />
        <Stat
          label="Gallons disposed"
          value={number(totals.disposedGallons)}
          note={`${plural(totals.loads, "load")} at the facility`}
        />
        <Stat
          label="Difference"
          value={number(Math.abs(gap))}
          note={
            totals.loads === 0
              ? "No disposal runs"
              : gap === 0
                ? "Every load matches"
                : gap > 0
                  ? "Received less than collected"
                  : "Received more than collected"
          }
        />
        <Stat
          label="On the trucks now"
          value={number(totals.onTrucksGallons)}
          note="Waiting for a disposal run"
        />
      </Grid>
      <ChartCard
        title={`Gallons collected, by ${BUCKET_WORDS[size]}`}
        columns={report.chart.map((column, index) => {
          const labels = bucketLabels(column, index === 0);
          return {
            key: column.from,
            axis: labels.axis,
            full: labels.full,
            value: column.gallons,
            valueText: `${number(column.gallons)} gal`,
          };
        })}
        axis={compact}
        heads={[BUCKET_HEAD[size], "Gallons collected"]}
        nothing="No service report was signed in these days."
      />
      <TableCard
        title="Disposal runs"
        name="gallons"
        range={report.range}
        empty={
          report.loads.length === 0 && (
            <EmptyState title="No disposal runs in these days">
              A load counts here on the day its disposal report says it was
              emptied at the facility.
            </EmptyState>
          )
        }
      >
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Load</th>
              <th scope="col">Truck</th>
              <th scope="col">Disposed</th>
              <th scope="col" className="num">
                Jobs
              </th>
              <th scope="col" className="num">
                Collected
              </th>
              <th scope="col" className="num">
                Received
              </th>
              <th scope="col" className="num">
                Difference
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {report.loads.map((load) => (
              <tr key={load.id}>
                <td>
                  <Link href={routes.load(load.id)}>{load.label}</Link>
                </td>
                <td data-label="Truck">{load.truck}</td>
                <td data-label="Disposed">
                  <span>
                    {date(load.disposedOn)}
                    {load.ticketNumber && (
                      <span className="subline">
                        Ticket {load.ticketNumber}
                      </span>
                    )}
                  </span>
                </td>
                <td className="num" data-label="Jobs">
                  {number(load.jobs)}
                </td>
                <td className="num" data-label="Collected">
                  {number(load.collectedGallons)}
                </td>
                <td className="num" data-label="Received">
                  {number(load.receivedGallons)}
                </td>
                <td className="num" data-label="Difference">
                  {load.gapGallons === 0
                    ? "None"
                    : `${number(Math.abs(load.gapGallons))} ${load.gapGallons > 0 ? "short" : "over"}`}
                </td>
                <td data-label="Status">
                  <Pill tone={load.status === "closed" ? "green" : "amber"}>
                    {load.status === "closed" ? "Closed" : "To close"}
                  </Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    </>
  );
}

export function TechniciansView({ report }: { report: TechnicianReport }) {
  const { totals } = report;
  return (
    <>
      <Grid min={150}>
        <Stat label="Visits done" value={number(totals.visits)} />
        <Stat
          label="Hours on site"
          value={hoursLabel(totals.onSiteMinutes)}
          note="From Start to Complete"
        />
        <Stat
          label="Hours booked"
          value={hoursLabel(totals.bookedMinutes)}
          note="Blocks on the dispatch board"
        />
        <Stat label="Gallons" value={number(totals.gallons)} />
      </Grid>
      <TableCard
        title="By technician"
        name="technicians"
        range={report.range}
        empty={
          report.technicians.length === 0 && (
            <EmptyState title="No technicians yet">
              Add them in Settings, under Staff.
            </EmptyState>
          )
        }
      >
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Technician</th>
              <th scope="col" className="num">
                Visits done
              </th>
              <th scope="col" className="num">
                On site
              </th>
              <th scope="col" className="num">
                Booked
              </th>
              <th scope="col" className="num">
                Gallons
              </th>
              <th scope="col" className="num">
                Handed back
              </th>
              <th scope="col" className="num">
                Disposal runs
              </th>
            </tr>
          </thead>
          <tbody>
            {report.technicians.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td className="num" data-label="Visits done">
                  {number(row.visits)}
                </td>
                <td className="num" data-label="On site">
                  {hoursLabel(row.onSiteMinutes)}
                </td>
                <td className="num" data-label="Booked">
                  {hoursLabel(row.bookedMinutes)}
                </td>
                <td className="num" data-label="Gallons">
                  {number(row.gallons)}
                </td>
                <td className="num" data-label="Handed back">
                  {number(row.handedBack)}
                </td>
                <td className="num" data-label="Disposal runs">
                  {number(row.disposalRuns)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
      <p className="muted">
        Hours on site run from Start to Complete on the technician&apos;s phone.
        Hours booked are the blocks on the dispatch board, disposal runs
        included.
      </p>
    </>
  );
}

export function ReceivablesView({ report }: { report: ReceivablesReport }) {
  return (
    <>
      <Grid min={150}>
        {report.aging.map((age) => (
          <Stat
            key={age.age}
            label={AGE_LABEL[age.age]}
            value={wholeMoney(age.cents)}
            note={plural(age.count, "invoice")}
          />
        ))}
      </Grid>
      <TableCard
        title={`${plural(report.totals.count, "invoice")} unpaid, ${money(report.totals.cents)} in all`}
        name="receivables"
        range={report.range}
        empty={
          report.invoices.length === 0 && (
            <EmptyState title="Nothing unpaid">
              Every invoice sent in these days is paid.
            </EmptyState>
          )
        }
      >
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Customer</th>
              <th scope="col">Sent</th>
              <th scope="col">Due</th>
              <th scope="col">Payment</th>
              <th scope="col" className="num">
                Owed
              </th>
            </tr>
          </thead>
          <tbody>
            {report.invoices.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={routes.invoice(row.id)}>{row.label}</Link>
                </td>
                <td data-label="Customer">
                  <span>
                    {row.customer}
                    {row.place && row.place !== row.customer && (
                      <span className="subline">{row.place}</span>
                    )}
                  </span>
                </td>
                <td data-label="Sent">
                  {row.issuedOn ? date(row.issuedOn) : "Not sent"}
                </td>
                <td data-label="Due">
                  {row.dueOn ? date(row.dueOn) : "On receipt"}
                </td>
                <td data-label="Payment">
                  <Pill tone={STATE_TONE[row.state]}>{row.stateText}</Pill>
                </td>
                <td className="num" data-label="Owed">
                  {money(row.balanceCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    </>
  );
}
