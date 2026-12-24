import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/components/ui";
import { getCurrentUser } from "@/lib/api";
import { routes } from "@/lib/routes";

/**
 * Office top bar. The search comes with customers, "New job" with jobs and
 * the bell with the dashboard.
 */
export function TopBar() {
  return (
    <header className="topbar">
      <div className="row topbar__actions">
        <Suspense fallback={<Avatar tone="dark">&nbsp;</Avatar>}>
          <AccountLink />
        </Suspense>
      </div>
    </header>
  );
}

async function AccountLink() {
  const user = await getCurrentUser();
  return (
    <Link
      href={routes.account}
      className="avatar-link"
      aria-label={`Your account, ${user.name}`}
    >
      <Avatar tone="dark">{user.initials}</Avatar>
    </Link>
  );
}
