import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { apiGetReady, requireRole } from "@/lib/api";
import { reportPath, type TechReport } from "@/lib/report";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Photos" };

type Props = PageProps<"/tech/jobs/[id]/photos/[stage]">;

/** Technician 2a: the photo questions are screens of the report. */
export default function TechPhotosPage(props: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechPhotosContent {...props} />
    </Suspense>
  );
}

async function TechPhotosContent({ params }: Props): Promise<never> {
  await requireRole("technician");
  const { id, stage } = await params;
  const view = await apiGetReady<TechReport>(reportPath(id));
  if (!view) redirect(routes.tech.job(id));
  const question = view.questions.find(
    (item) => item.type === "photo" && item.stage === stage,
  );
  redirect(routes.tech.report(id, question?.position));
}
