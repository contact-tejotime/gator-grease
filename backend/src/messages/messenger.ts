import { eq } from "drizzle-orm";
import type { Database, Executor } from "../db/client.ts";
import { messages } from "../db/schema/index.ts";
import type { Box } from "../lib/crypto.ts";
import type { Logger } from "../lib/logger.ts";
import { readStored } from "../modules/files/stored.ts";
import type { JobQueue } from "../queue/queue.ts";
import type { Storage } from "../storage/storage.ts";
import { emailHtml, emailText, textMessage, withoutLink } from "./render.ts";
import type { MessageContent } from "./templates.ts";
import type { Transports } from "./transports.ts";

export type SendInput = {
  companyId: string;
  /** Company name, for the header of the email. */
  company: string;
  channel: "email" | "text";
  to: string;
  content: MessageContent;
  /** The login it belongs to, if any. */
  userId?: string;
  /** Stored files to attach to an email. */
  attachments?: string[];
};

type Sealed = { text: string; html?: string };

/**
 * The one way to send an email or a text. It never fails the request: without
 * keys the message is stored as "not_configured", and a provider that is down
 * is tried again in the background.
 */
export function createMessenger(parts: {
  db: Database;
  queue: JobQueue;
  transports: Transports;
  box: Box;
  storage: Storage;
  logger: Logger;
  now: () => Date;
}) {
  const { db, queue, transports, box, storage, logger, now } = parts;

  return {
    async send(
      executor: Executor,
      input: SendInput,
    ): Promise<{ id: string; status: "queued" | "not_configured" }> {
      const { channel, content } = input;
      const configured =
        transports[channel] !== null &&
        (transports.reaches?.(input.to) ?? true);
      const text =
        channel === "email" ? emailText(content) : textMessage(content);
      const full: Sealed =
        channel === "email"
          ? { text, html: emailHtml(content, input.company) }
          : { text };

      const [message] = await executor
        .insert(messages)
        .values({
          companyId: input.companyId,
          userId: input.userId,
          channel,
          recipient: input.to,
          template: content.template,
          subject: channel === "email" ? content.subject : null,
          body: withoutLink(text, content),
          sealedBody: configured ? box.seal(JSON.stringify(full)) : null,
          status: configured ? "queued" : "not_configured",
          attachmentFileIds: input.attachments ?? [],
          createdAt: now(),
        })
        .returning({ id: messages.id });
      if (!message) throw new Error("The message was not saved.");

      if (configured) {
        await queue.send(executor, "deliver-message", {
          messageId: message.id,
        });
      }
      return {
        id: message.id,
        status: configured ? "queued" : "not_configured",
      };
    },

    /** Runs in the background. Throws to be tried again. */
    async deliver(messageId: string, lastTry: boolean): Promise<void> {
      const message = await db.query.messages.findFirst({
        where: eq(messages.id, messageId),
      });
      if (!message || message.status !== "queued" || !message.sealedBody) {
        return;
      }

      try {
        const full = JSON.parse(box.open(message.sealedBody)) as Sealed;
        if (message.channel === "email") {
          if (!transports.email) throw new Error("Email is switched off.");
          const attachments = [];
          for (const fileId of message.attachmentFileIds) {
            const file = await readStored({ db, storage }, fileId);
            if (!file) continue;
            attachments.push({
              filename: file.name,
              contentType: file.type,
              content: file.data,
            });
          }
          await transports.email({
            ...(attachments.length > 0 && { attachments }),
            to: message.recipient,
            subject: message.subject ?? "",
            text: full.text,
            html: full.html ?? "",
          });
        } else {
          if (!transports.text) throw new Error("Texts are switched off.");
          await transports.text({ to: message.recipient, text: full.text });
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        logger.warn({ messageId, lastTry, reason }, "message not delivered");
        await db
          .update(messages)
          .set(
            lastTry
              ? { status: "failed", sealedBody: null, error: reason }
              : { error: reason },
          )
          .where(eq(messages.id, messageId));
        if (!lastTry) throw error;
        return;
      }

      await db
        .update(messages)
        .set({ status: "sent", sentAt: now(), sealedBody: null, error: null })
        .where(eq(messages.id, messageId));
    },
  };
}

export type Messenger = ReturnType<typeof createMessenger>;
