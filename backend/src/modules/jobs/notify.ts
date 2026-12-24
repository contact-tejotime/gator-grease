import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import type { MessageContent } from "../../messages/templates.ts";
import type { Company } from "../company/company.ts";
import { writeDiary, type Author } from "./diary.ts";

export type Delivery = {
  channel: "email" | "text";
  to: string;
  /** "not_configured": email or texts are switched off, nothing was sent. */
  status: "queued" | "not_configured";
};

/**
 * Sends one message to someone at the customer, by email and by text, and
 * writes each in the diary of the job. Without an address it is left out.
 */
export async function tellCustomer(
  context: AppContext,
  executor: Executor,
  input: {
    company: Company;
    jobId: string | null;
    author: Author;
    /** What it is, for the diary: "Quote". */
    what: string;
    content: MessageContent;
    emails?: (string | null)[];
    mobile?: string | null;
    attachments?: string[];
  },
): Promise<Delivery[]> {
  const { company, content } = input;
  const emails = [
    ...new Set((input.emails ?? []).filter((email) => email !== null)),
  ];
  const targets = [
    ...emails.map((to) => ({ channel: "email" as const, to })),
    ...(input.mobile ? [{ channel: "text" as const, to: input.mobile }] : []),
  ];
  const deliveries: Delivery[] = [];
  for (const { channel, to } of targets) {
    const message = await context.messenger.send(executor, {
      companyId: company.id,
      company: company.name,
      channel,
      to,
      content,
      attachments: channel === "email" ? input.attachments : undefined,
    });
    deliveries.push({ channel, to, status: message.status });
    if (input.jobId) {
      await writeDiary(context, executor, {
        companyId: company.id,
        jobId: input.jobId,
        kind: "message",
        author: input.author,
        text: `${input.what} by ${channel} to ${to}.`,
        messageId: message.id,
      });
    }
  }
  return deliveries;
}
