import type { Metadata } from "next";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { DisposalRun, DisposalSaved } from "@/components/tech/DisposalRun";
import { apiGet, requireRole } from "@/lib/api";
import { localDay } from "@/lib/format";
import type { TechLoadAnswer } from "@/lib/loads";

export const metadata: Metadata = { title: "Disposal run" };

type Props = PageProps<"/tech/disposal/[loadId]">;

/** Technician 6. The disposal run of one truck load. */
export default function TechDisposalPage(props: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TechDisposalContent {...props} />
    </Suspense>
  );
}

async function TechDisposalContent({ params }: Props) {
  const user = await requireRole("technician");
  const { loadId } = await params;
  const answer = await apiGet<TechLoadAnswer>(`/tech/loads/${loadId}`);
  // Recorded already: the office checks it and closes the load.
  if (answer.load.disposal?.recordedAt || answer.load.status !== "open") {
    return <DisposalSaved load={answer.load} />;
  }
  return (
    <DisposalRun
      answer={answer}
      technicianName={user.name}
      today={localDay(new Date(), user.company.timeZone)}
    />
  );
}
