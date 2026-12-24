import { MobileShell } from "@/components/mobile/MobileShell";

/** "Technician on the way" link, sent to the customer by text and email. */
export default function TrackLayout({ children }: LayoutProps<"/track">) {
  return <MobileShell>{children}</MobileShell>;
}
