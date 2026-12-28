import type { Metadata } from "next";
import { Suspense } from "react";
import McHelpMenu from "@/components/mailcrm/McHelpMenu";
import McTabs from "@/components/mailcrm/McTabs";
import McTestModeBanner from "@/components/mailcrm/McTestModeBanner";
import { McToastProvider } from "@/components/mailcrm/McToast";
import McTour from "@/components/mailcrm/McTour";
import { t } from "@/components/mailcrm/shared/i18n";
import { PageHead } from "@/components/ui";
import "./mailcrm.css";
import "./screens.css";

export const metadata: Metadata = { title: "MailCRM" };

/**
 * MailCRM (docs/mailcrm.md): cold email from the company's own mailboxes. Around every section: the
 * Help menu, the test mode banner, the tabs, and the tour, which opens by itself the first time.
 * The API lets only office admins in, and each page's own read sends the others to log in.
 */
export default function MailcrmLayout({ children }: LayoutProps<"/mailcrm">) {
  return (
    <div className="mc-root mc-page">
      <McToastProvider>
        <PageHead title={t.mailcrm.title} detail={t.mailcrm.subtitle}>
          <McHelpMenu />
        </PageHead>
        <McTestModeBanner />
        {/* The tabs need the address, which is not known ahead of time on
            pages about one campaign or lead. */}
        <Suspense fallback={<div className="tab-nav mc-tabs" />}>
          <McTabs />
        </Suspense>
        {children}
      </McToastProvider>
      <McTour />
    </div>
  );
}
