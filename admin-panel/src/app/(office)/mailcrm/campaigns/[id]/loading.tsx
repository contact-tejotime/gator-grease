import Skeleton from "@/components/mailcrm/shared/Skeleton";
import { CardSkeleton } from "@/components/mailcrm/shared/CardSkeletons";

/** /mailcrm/campaigns/[id]: the heading, the tabs, then the tab's content. */
export default function CampaignLoading() {
  return (
    <>
      <Skeleton
        width={180}
        height={14}
        radius={6}
        style={{ marginBottom: 14 }}
      />
      <Skeleton
        width={340}
        height={28}
        radius={8}
        style={{ marginBottom: 10 }}
      />
      <Skeleton
        width={420}
        height={14}
        radius={6}
        style={{ marginBottom: 20 }}
      />
      <Skeleton height={38} radius={8} style={{ marginBottom: 18 }} />
      <CardSkeleton lines={8} />
    </>
  );
}
