import { MobileShell } from "@/components/mobile/MobileShell";

/** Payment link sent to the customer with the invoice. */
export default function PayLayout({ children }: LayoutProps<"/pay">) {
  return <MobileShell>{children}</MobileShell>;
}
