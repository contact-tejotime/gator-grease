import type { Metadata } from "next";
import { MobileShell } from "@/components/mobile/MobileShell";

/** The address holds a secret: it must not reach other sites. */
export const metadata: Metadata = { referrer: "no-referrer" };

/** The invoice link sent to the customer with the invoice. */
export default function PayLayout({ children }: LayoutProps<"/pay">) {
  return <MobileShell>{children}</MobileShell>;
}
