import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SavedViews, type SavedView } from "@/components/jobs/SavedViews";
import {
  Button,
  Chip,
  EmptyState,
  Filter,
  Icon,
  PageHead,
  PageSkeleton,
  Pager,
  Pill,
  Tab,
  Tabs,
} from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import { date, localDay, money } from "@/lib/format";
import {
  CATEGORIES,
  JOB_STATUS,
  type Category,
  type JobStatus,
} from "@/lib/jobs";
import { one, pick, withQuery } from "@/lib/query";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Jobs" };

type Row = {
  id: string;
  number: number;
  status: JobStatus;
  category: Category;
  description: string;
  createdAt: string;
  customer: string;
  location: string;
  city: string;
  totalCents: number;
};
type List = {
  jobs: Row[];
  counts: Record<string, number>;
  counties: string[];
  page: number;
  pageSize: number;
  total: number;
};

const VIEWS = {
  all: "All",
  drafts: "Drafts",
  quotes: "Quotes",
  to_schedule: "To schedule",
  in_progress: "In progress",
  completed: "Completed",
  failed: "Failed",
} as const;
const FILTERS = ["view", "period", "county", "customer"] as const;

/** Office 2. Jobs list. */
export default function JobsPage(props: PageProps<"/jobs">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Jobs {...props} />
    </Suspense>
  );
}

async function Jobs({ searchParams }: PageProps<"/jobs">) {
  const search = await searchParams;
  const [user, list, { views }] = await Promise.all([
    getCurrentUser(),
    apiGet<List>(`/jobs${pick(search, [...FILTERS, "page"])}`),
    apiGet<{ views: SavedView[] }>("/saved-views?page=jobs"),
  ]);
  const view = one(search.view) ?? "all";
  const { timeZone } = user.company;
  const customer = one(search.customer);
  return (
    <>
      <PageHead
        title="Jobs"
        detail="Every quote, visit and invoice in one list"
      >
        <a
          className="btn btn--secondary"
          href={`/api/v1/jobs/export.csv${pick(search, FILTERS)}`}
          download
        >
          Export
        </a>
        <Button href={routes.newJob}>
          <Icon name="plus" /> New job
        </Button>
      </PageHead>
      <Tabs label="Job views">
        {Object.entries(VIEWS).map(([name, label]) => (
          <Tab
            key={name}
            href={withQuery(routes.jobs, search, {
              view: name === "all" ? null : name,
              page: null,
            })}
            active={view === name}
            count={list.counts[name] ?? 0}
          >
            {label}
          </Tab>
        ))}
      </Tabs>
      <div className="row">
        <Filter
          name="period"
          label="Date"
          options={[
            ["30", "last 30 days"],
            ["90", "last 90 days"],
            ["365", "last year"],
            ["all", "any"],
          ]}
        />
        <Filter
          name="county"
          label="County"
          options={[
            ["", "any"],
            ...list.counties.map((name): [string, string] => [name, name]),
          ]}
        />
        {customer && (
          <Chip href={withQuery(routes.jobs, search, { customer: null })}>
            One customer: show all
          </Chip>
        )}
        <SavedViews page="jobs" views={views} />
      </div>
      <div className="card card--flush">
        {list.jobs.length === 0 ? (
          <EmptyState title="No jobs here">
            Try another tab or a longer period.
          </EmptyState>
        ) : (
          <table className="table table--cards">
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Customer</th>
                <th scope="col">Status</th>
                <th scope="col">Created</th>
                <th className="num" scope="col">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {list.jobs.map((job) => (
                <tr key={job.id}>
                  <td>
                    <Link href={routes.job(job.id)}>
                      <span className="cards-only">Job </span>
                      {job.number}
                    </Link>
                  </td>
                  <td data-label="Customer">
                    <span>
                      {job.customer}
                      <span className="subline">
                        {job.location === job.customer
                          ? job.description
                          : `${job.location}, ${job.city}`}
                      </span>
                    </span>
                  </td>
                  <td data-label="Status">
                    <span className="row">
                      <Pill tone={JOB_STATUS[job.status].tone}>
                        {JOB_STATUS[job.status].label}
                      </Pill>
                      {job.category !== "standard" && (
                        <Pill tone="red">{CATEGORIES[job.category]}</Pill>
                      )}
                    </span>
                  </td>
                  <td data-label="Created">
                    {date(localDay(job.createdAt, timeZone))}
                  </td>
                  <td className="num" data-label="Total">
                    {money(job.totalCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pager
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          noun="jobs"
        />
      </div>
    </>
  );
}
