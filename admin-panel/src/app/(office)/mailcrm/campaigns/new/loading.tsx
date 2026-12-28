import { CardSkeleton } from "@/components/mailcrm/shared/CardSkeletons";

/** /mailcrm/campaigns/new: the form. */
export default function NewCampaignLoading() {
  return <CardSkeleton lines={10} />;
}
