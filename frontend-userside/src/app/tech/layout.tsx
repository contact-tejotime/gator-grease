import { MobileShell } from "@/components/mobile/MobileShell";

/** Technician portal: opened on a phone, in the browser. */
export default function TechLayout({ children }: LayoutProps<"/tech">) {
  return <MobileShell>{children}</MobileShell>;
}
