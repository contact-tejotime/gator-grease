import type { Metadata } from "next";
import { MobileShell } from "@/components/mobile/MobileShell";

/** The address holds a secret: it must not reach other sites. */
export const metadata: Metadata = { referrer: "no-referrer" };

export default function TrackLayout({ children }: LayoutProps<"/track">) {
  return <MobileShell>{children}</MobileShell>;
}
