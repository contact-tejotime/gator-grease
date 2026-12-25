import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/components/ui";
import { apiOptional, getCurrentUser } from "@/lib/api";
import { routes } from "@/lib/routes";
import { roleLabel } from "@/lib/user";
import type { NavCounts } from "./nav";
import { SidebarNav } from "./SidebarNav";
import { SidebarNavList } from "./SidebarNavList";

/** Office sidebar: brand, grouped links, signed-in user. */
export function Sidebar() {
  return (
    <nav className="sidebar" aria-label="Office">
      <div className="brand">
        <span className="brand__logo">G</span>
        <span className="brand__name">Gator Grease</span>
      </div>
      {/* usePathname waits for the URL on pages whose id is not known at
          build time. Until then the links show without a highlight. */}
      <Suspense fallback={<SidebarNavList pathname={null} />}>
        <CountedNav />
      </Suspense>
      <Suspense fallback={null}>
        <SidebarUser />
      </Suspense>
    </nav>
  );
}

/** The links, with the counts of what waits in each area. */
async function CountedNav() {
  return <SidebarNav counts={await apiOptional<NavCounts>("/nav-counts")} />;
}

async function SidebarUser() {
  const user = await getCurrentUser();
  return (
    <Link href={routes.account} className="sidebar__user">
      <Avatar>{user.initials}</Avatar>
      <span>
        <b>{user.name}</b>
        <br />
        {roleLabel(user.roles)}
      </span>
    </Link>
  );
}
