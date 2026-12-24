import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveVisit } from "@/components/customer/LiveVisit";
import { DeadLink } from "@/components/mobile/DeadLink";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { apiFind } from "@/lib/api";
import { visitPath, type Visit } from "@/lib/scheduling";

export const metadata: Metadata = { title: "Your visit" };

type Props = PageProps<"/track/[token]">;

/** Customer B1. Technician on the way. */
export default function TrackPage({ params }: Props) {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <TrackContent params={params} />
    </Suspense>
  );
}

async function TrackContent({ params }: Pick<Props, "params">) {
  const { token } = await params;
  const visit = await apiFind<Visit>(visitPath(token));
  if (!visit) return <DeadLink what="follow your visit" />;
  return <LiveVisit token={token} first={visit} />;
}
