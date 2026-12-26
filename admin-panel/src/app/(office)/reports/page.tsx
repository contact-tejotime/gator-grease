import type { Metadata } from "next";
import { Suspense } from "react";
import { RangeBar } from "@/components/reports/RangeBar";
import {
  GallonsView,
  ReceivablesView,
  RevenueView,
  TechniciansView,
} from "@/components/reports/ReportViews";
import { PageHead, PageSkeleton, Tab, Tabs } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import { localDay } from "@/lib/format";
import { one } from "@/lib/query";
import {
  isReport,
  rangeFrom,
  rangeQuery,
  rangeWords,
  REPORTS,
  type GallonsReport,
  type ReceivablesReport,
  type ReportName,
  type RevenueReport,
  type TechnicianReport,
} from "@/lib/reports";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Reports" };

/**
 * The company's figures over any days: revenue by customer, gallons and
 * disposal, technicians' jobs and hours, and what is still unpaid. Each one
 * downloads as a CSV file with the same rows.
 */
export default function ReportsPage(props: PageProps<"/reports">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports {...props} />
    </Suspense>
  );
}

/** What the days mean for each report. */
const RANGE_NOTE: Record<ReportName, string> = {
  revenue: "Invoices sent in these days",
  gallons: "Reports signed and loads disposed in these days",
  technicians: "Visits done in these days",
  receivables: "Invoices sent in these days, as late as they are today",
};

async function Reports({ searchParams }: PageProps<"/reports">) {
  const search = await searchParams;
  const chosen = one(search.report);
  const report: ReportName = isReport(chosen) ? chosen : "revenue";
  const user = await getCurrentUser();
  const today = localDay(new Date(), user.company.timeZone);
  const { range, preset } = rangeFrom(search, report, today);
  // Another report keeps the days chosen here, but starts on its own
  // default when none were.
  const kept: Record<string, string | null> =
    preset === null
      ? range
      : one(search.range) === preset
        ? { range: preset }
        : {};
  return (
    <>
      <PageHead
        title="Reports"
        detail="Money, gallons and hours over any days, each with its CSV file"
      />
      <Tabs label="Reports">
        {(Object.keys(REPORTS) as ReportName[]).map((name) => (
          <Tab
            key={name}
            href={routes.report(name, kept)}
            active={name === report}
          >
            {REPORTS[name].tab}
          </Tab>
        ))}
      </Tabs>
      <RangeBar report={report} preset={preset} range={range} />
      <div>
        <h2>{REPORTS[report].title}</h2>
        <p className="muted">
          {rangeWords(range)}. {RANGE_NOTE[report]}.
        </p>
      </div>
      <ReportBody
        report={report}
        path={`/reports/${report}${rangeQuery(range)}`}
      />
    </>
  );
}

async function ReportBody({
  report,
  path,
}: {
  report: ReportName;
  path: string;
}) {
  switch (report) {
    case "revenue":
      return <RevenueView report={await apiGet<RevenueReport>(path)} />;
    case "gallons":
      return <GallonsView report={await apiGet<GallonsReport>(path)} />;
    case "technicians":
      return <TechniciansView report={await apiGet<TechnicianReport>(path)} />;
    case "receivables":
      return <ReceivablesView report={await apiGet<ReceivablesReport>(path)} />;
  }
}
