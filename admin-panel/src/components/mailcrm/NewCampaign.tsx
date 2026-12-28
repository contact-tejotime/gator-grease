"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { t, format } from "@/components/mailcrm/shared/i18n";
import CampaignForm from "./CampaignForm";
import { useMcToast } from "./McToast";
import { newCampaignDraft } from "./campaign-utils";
import type { Mailbox } from "./types";

/** The New campaign page. A new campaign opens on its Sequences tab: writing the emails comes next. */
export default function NewCampaign({
  mailboxes,
  timeZone,
}: {
  mailboxes: Mailbox[];
  timeZone: string | null;
}) {
  const router = useRouter();
  const toast = useMcToast();
  const [initial] = useState(() => ({
    ...newCampaignDraft(timeZone),
    mailboxIds: mailboxes
      .filter((m) => !m.detached && !m.paused)
      .map((m) => m.id),
  }));
  return (
    <>
      <nav className="mc-crumbs" aria-label={t.mailcrm.campaigns.crumbs}>
        <Link href="/mailcrm/campaigns">{t.mailcrm.tabs.campaigns}</Link> /{" "}
        <span>{t.mailcrm.campaigns.new}</span>
      </nav>
      <CampaignForm
        mode="create"
        initial={initial}
        mailboxes={mailboxes}
        onSaved={(c) => {
          toast.ok(
            format(t.mailcrm.campaigns.toasts.created, { name: c.name }),
          );
          router.push(`/mailcrm/campaigns/${c.id}?tab=sequences`);
        }}
        onCancel={() => router.push("/mailcrm/campaigns")}
      />
    </>
  );
}
