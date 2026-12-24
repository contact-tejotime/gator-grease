import { Sidebar } from "@/components/office/Sidebar";
import { TopBar } from "@/components/office/TopBar";

/** Office portal frame: sidebar, top bar, then the page. */
export default function OfficeLayout({ children }: LayoutProps<"/office">) {
  return (
    <div className="office">
      <Sidebar />
      <div className="office__content">
        <TopBar />
        <main className="page">{children}</main>
      </div>
    </div>
  );
}
