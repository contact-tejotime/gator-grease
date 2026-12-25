import type { Metadata } from "next";
import { Suspense } from "react";
import { JobCard } from "@/components/jobs/JobCard";
import { JobEditor } from "@/components/jobs/JobEditor";
import { PageSkeleton } from "@/components/ui";
import { apiGet, getCurrentUser } from "@/lib/api";
import type { JobPhotos, ReportView } from "@/lib/forms";
import type { JobRecord, JobTemplate, PriceItem } from "@/lib/jobs";
import { one } from "@/lib/query";

export const metadata: Metadata = { title: "Job" };

/** Office 3 while the job is a draft, office 4 after that. */
export default function JobPage(props: PageProps<"/jobs/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobContent {...props} />
    </Suspense>
  );
}

async function JobContent({ params, searchParams }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  const record = await apiGet<JobRecord>(`/jobs/${encodeURIComponent(id)}`);
  const [user, { items }] = await Promise.all([
    getCurrentUser(),
    apiGet<{ items: PriceItem[] }>("/price-list"),
  ]);
  if (record.job.status === "draft") {
    const { templates } = await apiGet<{ templates: JobTemplate[] }>(
      "/job-templates",
    );
    return (
      <JobEditor
        key={record.job.id}
        initial={record}
        templates={templates}
        prices={items}
        timeZone={user.company.timeZone}
      />
    );
  }
  const tab = one((await searchParams).tab) ?? "overview";
  const path = `/jobs/${encodeURIComponent(id)}`;
  return (
    <JobCard
      record={record}
      prices={items}
      timeZone={user.company.timeZone}
      tab={tab}
      report={
        tab === "report"
          ? await apiGet<ReportView>(`${path}/report`)
          : undefined
      }
      photos={
        tab === "photos" ? await apiGet<JobPhotos>(`${path}/photos`) : undefined
      }
    />
  );
}
