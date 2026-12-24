import { Suspense } from "react";
import { AccountLink } from "@/components/mobile/AccountLink";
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
      <main className="page portal__main">{children}</main>
    </div>
  );
}

async function Person() {
  const user = await getCurrentUser();
  return (
    <span className="person">
      {user.name}
      <AccountLink user={user} />
    </span>
  );
}
