import { MobileShell } from "@/components/mobile/MobileShell";

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return <MobileShell>{children}</MobileShell>;
}
