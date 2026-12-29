import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  Button,
  EmptyState,
  Grid,
  Icon,
  PageHead,
  PageSkeleton,
  Pill,
  Tab,
  Tabs,
} from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import { date, money, number } from "@/lib/format";
import {
  reportPill,
  stateTone,
  type InvoiceList,
  type InvoiceView,
} from "@/lib/invoices";
import { one, pick, withQuery } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Invoices" };

const VIEWS: Record<InvoiceView, string> = {
  unpaid: "Unpaid",
  overdue: "Overdue",
  draft: "Drafts",
  paid: "Paid",
  void: "Void",
  all: "All",
};

/** Office 12. Invoices, payments and the reports they release. */
export default function InvoicesPage(props: PageProps<"/invoices">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Invoices {...props} />
    </Suspense>
  );
}

async function Invoices({ searchParams }: PageProps<"/invoices">) {
  const search = await searchParams;
  const chosen = one(search.view);
  const view: InvoiceView =
    chosen && chosen in VIEWS ? (chosen as InvoiceView) : "unpaid";
  const [user, list] = await Promise.all([
    getCurrentUser(),
    apiGet<InvoiceList>(`/invoices${pick(search, ["view", "q", "customer"])}`),
  ]);
  const { timeZone } = user.company;
  const q = one(search.q) ?? "";
  return (
    <>
      <PageHead
        title="Invoices"
        detail="The service report goes to the customer only after full payment"
      >
        <Button href={routes.newInvoice}>
          <Icon name="plus" /> New invoice
        </Button>
      </PageHead>
      <Grid min={170}>
        <div className="card stat">
          <span className="label">Awaiting payment</span>
          <b>{money(list.totals.awaitingCents)}</b>
          <small>
            {list.totals.overdueCount > 0
              ? `${number(list.totals.overdueCount)} overdue`
              : "Nothing overdue"}
          </small>
        </div>
        <div className="card stat">
          <span className="label">Paid this month</span>
          <b>{money(list.totals.paidThisMonthCents)}</b>
        </div>
        <div className="card stat">
          <span className="label">Reports released</span>
          <b>{number(list.totals.reportsReleased)}</b>
        </div>
        <div className="card stat">
          <span className="label">Reports held</span>
          <b>{number(list.totals.reportsHeld)}</b>
          <small>Waiting for payment</small>
        </div>
      </Grid>

      <div className="card card--flush">
        <div className="card__header">
          <h2>All invoices</h2>
          <form className="list-search" action={routes.invoices} role="search">
            {view !== "unpaid" && (
              <input type="hidden" name="view" value={view} />
            )}
            <input
              className="field"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Invoice or customer"
              aria-label="Search invoices"
            />
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </form>
        </div>
        <div style={{ padding: "0 16px" }}>
          <Tabs label="Invoice views">
            {(Object.keys(VIEWS) as InvoiceView[]).map((name) => (
              <Tab
                key={name}
                href={withQuery(routes.invoices, search, {
                  view: name === "unpaid" ? null : name,
                })}
                active={view === name}
                count={name === "all" ? undefined : list.counts[name]}
              >
                {VIEWS[name]}
              </Tab>
            ))}
          </Tabs>
        </div>
        {list.invoices.length === 0 ? (
          <EmptyState title="No invoices here">
            {q
              ? "Nothing matches the search. Try another word."
              : view === "unpaid"
                ? "Everything sent is paid. A completed job sends the next invoice."
                : "Try another tab."}
          </EmptyState>
        ) : (
          <table className="table table--cards">
            <thead>
              <tr>
                <th scope="col">Invoice</th>
                <th scope="col">Customer</th>
                <th scope="col">Job</th>
                <th className="num" scope="col">
                  Total
                </th>
                <th scope="col">Payment</th>
                <th scope="col">Service report</th>
              </tr>
            </thead>
            <tbody>
              {list.invoices.map((row) => {
                const report = reportPill(row.jobs, timeZone);
                return (
                  <tr key={row.id}>
                    <td>
                      <Link href={routes.invoice(row.id)}>{row.label}</Link>
                      <span className="subline">
                        {row.issuedOn
                          ? `Sent ${date(row.issuedOn)}`
                          : "Not sent"}
                      </span>
                    </td>
                    <td data-label="Customer">
                      <span>
                        {row.customer}
                        {row.combined ? (
                          <span className="subline">Combined invoice</span>
                        ) : (
                          row.place &&
                          row.place !== row.customer && (
                            <span className="subline">{row.place}</span>
                          )
                        )}
                      </span>
                    </td>
                    <td data-label="Job">
                      {row.jobs.length === 0
                        ? "None"
                        : row.jobs.map((job, index) => (
                            <span key={job.id}>
                              {index > 0 && ", "}
                              <Link href={routes.job(job.id)}>
                                {job.number}
                              </Link>
                            </span>
                          ))}
                    </td>
                    <td className="num" data-label="Total">
                      <span>
                        {money(row.totalCents)}
                        {row.paidCents > 0 && row.balanceCents > 0 && (
                          <span className="subline">
                            {money(row.balanceCents)} due
                          </span>
                        )}
                      </span>
                    </td>
                    <td data-label="Payment">
                      <Pill tone={stateTone(row)}>{row.stateText}</Pill>
                    </td>
                    <td data-label="Service report">
                      <Pill tone={report.tone}>{report.label}</Pill>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted">
        A payment on the invoice link is recorded by itself. Cash, a check, a
        bank transfer, or a card taken on the company&apos;s own reader is
        recorded by hand. When the balance reaches zero, the service report is
        emailed once and the job diary records it.
      </p>
    </>
  );
}
