import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { ReportFlow } from "@/components/tech/ReportFlow";
import { apiGetReady, requireRole } from "@/lib/api";
import { one } from "@/lib/query";
import { reportPath, type TechReport } from "@/lib/report";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Service report" };

type Props = PageProps<"/tech/jobs/[id]/report">;

/** Technician 2a and 3. The service report, one question at a time. */
export default function TechReportPage(props: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechReportContent {...props} />
    </Suspense>
  );
}

async function TechReportContent({ params, searchParams }: Props) {
  await requireRole("technician");
  const { id } = await params;
  const view = await apiGetReady<TechReport>(reportPath(id));
  // Before the start the report is not open yet: back to the steps.
  if (!view) redirect(routes.tech.job(id));
  const question = Number(one((await searchParams).q));
  return (
    <ReportFlow
      key={view.job.id}
      initial={view}
      start={Number.isInteger(question) && question > 0 ? question : null}
    />
  );
}
