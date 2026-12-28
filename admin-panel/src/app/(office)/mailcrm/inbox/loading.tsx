import Skeleton from "@/components/mailcrm/shared/Skeleton";
import { CardSkeleton } from "@/components/mailcrm/shared/CardSkeletons";

/** /mailcrm/inbox: the conversation list beside the open conversation. */
export default function UniboxLoading() {
  return (
    <div className="mc-unibox">
      <div>
        <Skeleton height={96} radius={12} style={{ marginBottom: 12 }} />
        <CardSkeleton lines={10} />
      </div>
      <CardSkeleton lines={12} />
    </div>
  );
}
