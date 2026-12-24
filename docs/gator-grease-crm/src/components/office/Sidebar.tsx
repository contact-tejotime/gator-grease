import { Suspense } from "react";
import { Avatar } from "@/components/ui";
import { SidebarNav } from "./SidebarNav";
import { SidebarNavList } from "./SidebarNavList";

/**
 * Office sidebar: brand, grouped links, signed-in user.
 * The user is the sample owner from the design. Read it from the session.
 */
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
        <SidebarNav />
      </Suspense>
      <div className="sidebar__user">
        <Avatar>MC</Avatar>
        <span>
          <b>Mitul</b>
          <br />
          Owner
        </span>
      </div>
    </nav>
  );
}
