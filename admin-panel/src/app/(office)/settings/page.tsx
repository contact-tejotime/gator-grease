import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { StaffSettings } from "@/components/settings/StaffSettings";
import { apiGet, getCurrentUser } from "@/lib/api";
import type { StaffMember } from "@/lib/staff";

export const metadata: Metadata = { title: "Settings" };

/**
 * Office 13. Settings. Staff access is here now; company details, prices,
 * trucks, the disposal facility, cost rates and rules join with the module
 * that needs them.
 */
export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const [user, { staff }] = await Promise.all([
    getCurrentUser(),
    apiGet<{ staff: StaffMember[] }>("/staff"),
  ]);
  const isOwner = user.roles.includes("owner");
  return (
    <>
      <div>
        <h1>Settings</h1>
        <p className="muted">
          {isOwner
            ? "Staff and what they can open"
            : "Staff and what they can open. Only the owner can change this."}
        </p>
      </div>
      <StaffSettings staff={staff} canEdit={isOwner} ownId={user.id} />
    </>
  );
}
