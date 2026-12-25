import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { SignAndComplete } from "@/components/tech/SignAndComplete";
import { apiGet, apiGetReady, requireRole } from "@/lib/api";
import { reportPath, type TechReport } from "@/lib/report";
import { routes } from "@/lib/routes";
import { techPath, type TechJob } from "@/lib/scheduling";

export const metadata: Metadata = { title: "Sign and complete" };

type Props = PageProps<"/tech/jobs/[id]/sign">;

/** Technician 4. Sign and complete. */
export default function TechSignPage(props: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechSignContent {...props} />
    </Suspense>
  );
}

async function TechSignContent({ params }: Props) {
  await requireRole("technician");
  const { id } = await params;
  const view = await apiGetReady<TechReport>(reportPath(id));
  if (!view) redirect(routes.tech.job(id));
  // Signed already: the Done screen shows what was saved.
  if (view.report.status !== "in_progress") redirect(routes.tech.done(id));
  const job = await apiGet<TechJob>(techPath(id));
  return (
    <SignAndComplete
      view={view}
      contactName={job.location.contactName ?? job.location.managerName}
    />
  );
}
