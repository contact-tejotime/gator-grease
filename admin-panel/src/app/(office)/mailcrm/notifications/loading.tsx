import Skeleton from "@/components/mailcrm/shared/Skeleton";
import { CardSkeleton } from "@/components/mailcrm/shared/CardSkeletons";

/** /mailcrm/notifications: the tabs, the search and types, then the list. */
export default function NotificationsLoading() {
  return (
    <>
      <Skeleton height={36} radius={8} style={{ marginBottom: 14 }} />
      <Skeleton height={36} radius={8} style={{ marginBottom: 14 }} />
      <CardSkeleton lines={8} />
    </>
  );
}
