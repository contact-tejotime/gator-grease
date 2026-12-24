"use client";

import { usePathname } from "next/navigation";
import { SidebarNavList } from "./SidebarNavList";

/** Sidebar links with the current area highlighted. */
export function SidebarNav() {
  const pathname = usePathname();
  return <SidebarNavList pathname={pathname} />;
}
