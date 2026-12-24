import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { getCurrentUser } from "@/lib/api";
import { homeFor } from "@/lib/site";

/** Sends each person to their first page. */
export default function StartPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <GoHome />
    </Suspense>
  );
}

async function GoHome(): Promise<never> {
  const { roles } = await getCurrentUser();
  redirect(homeFor(roles));
}
