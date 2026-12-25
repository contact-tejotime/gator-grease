"use client";

import { usePathname } from "next/navigation";
import type { NavCounts } from "./nav";
import { SidebarNavList } from "./SidebarNavList";

/** Sidebar links with the current area highlighted. */
export function SidebarNav({ counts }: { counts: NavCounts | null }) {
  const pathname = usePathname();
  return <SidebarNavList pathname={pathname} counts={counts} />;
}
