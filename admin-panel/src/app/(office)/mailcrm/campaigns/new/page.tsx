import NewCampaign from "@/components/mailcrm/NewCampaign";
import McUnavailable from "@/components/mailcrm/McUnavailable";
import type { Mailbox, ServerInfo } from "@/components/mailcrm/types";
import { getMailcrm } from "@/lib/mailcrm";

/** MailCRM → Campaigns → New: name, mailboxes, sending days and window, and the options. */
export default async function NewCampaignPage() {
  const [mailboxes, server] = await Promise.all([
    getMailcrm<Mailbox[]>("mailboxes"),
    getMailcrm<ServerInfo>("settings/server-info"),
  ]);
  if (!mailboxes.ok) return <McUnavailable read={mailboxes} />;
  return (
    <NewCampaign
      mailboxes={mailboxes.data}
      timeZone={server.ok ? server.data.timezone : null}
    />
  );
}
