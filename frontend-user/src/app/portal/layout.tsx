import { Suspense } from "react";
import { AccountLink } from "@/components/mobile/AccountLink";
import { LeaveButton } from "@/components/portal/LeaveButton";
import { getCurrentUser } from "@/lib/api";

/** Customer portal frame. */
export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <div className="portal">
      <header className="portal__header spread">
        <div className="brand">
          <span className="brand__logo">G</span>
          Gator Grease customer portal
        </div>
        <Suspense fallback={null}>
          <Person />
        </Suspense>
      </header>
      <Suspense fallback={null}>
        <LookingOn />
      </Suspense>
      <main className="page portal__main">{children}</main>
    </div>
  );
}

async function Person() {
  const user = await getCurrentUser();
  // An admin looking on changes nothing here, not even their own account.
  if (user.readOnly) return null;
  return (
    <span className="person">
      {user.name}
      <AccountLink user={user} />
    </span>
  );
}

/** An admin looking at the portal: whose it is, and the way out. */
async function LookingOn() {
  const user = await getCurrentUser();
  if (!user.readOnly) return null;
  return (
    <div className="looking-on" role="status">
      <span>
        You are looking at the portal of{" "}
        <b>{user.customer?.name ?? "this customer"}</b> as {user.name}. Nothing
        can be changed here.
      </span>
      <LeaveButton />
    </div>
  );
}
