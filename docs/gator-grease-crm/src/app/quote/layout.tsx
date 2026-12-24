import { MobileShell } from "@/components/mobile/MobileShell";

/** Quote link sent to the customer by email or text. */
export default function QuoteLayout({ children }: LayoutProps<"/quote">) {
  return <MobileShell>{children}</MobileShell>;
}
