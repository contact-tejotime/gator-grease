import { sql } from "drizzle-orm";
import { fromDrizzle, PgBoss } from "pg-boss";
import type { Executor } from "../db/client.ts";
import type { Logger } from "../lib/logger.ts";
import type { StripeNews } from "../modules/online/stripe.ts";

/** Work that runs after the request: add a name here, a handler in handlers.ts. */
export type JobData = {
  "deliver-message": { messageId: string };
  "clean-up": Record<string, never>;
  /** Daily: the work orders and bookings of the contracts. */
  "contract-visits": Record<string, never>;
  /** Hourly: reminders for tomorrow's visits, at 9 where the company is. */
  "visit-reminders": Record<string, never>;
  /** Every minute: invoices "Take payment" held for more than 30 minutes. */
  "held-invoices": Record<string, never>;
  /** A message from Stripe that passed the signature check. */
  "stripe-news": { news: StripeNews };
  /** Every 10 minutes: online payments Stripe has said nothing about. */
  "check-online-payments": Record<string, never>;
  /** The balance changed: pay pages that ask for the old one are closed. */
  "close-pay-pages": { invoiceId: string };
  "charge-saved-card": { onlinePaymentId: string };
  /** Some minutes after a card was declined on Stripe's page. */
  "payment-declined": { onlinePaymentId: string };
  /** A card the customer took back or replaced leaves Stripe too. */
  "forget-card": { stripeCardId: string };
};

/** When the timed jobs run, in UTC. */
const SCHEDULES: Partial<Record<JobName, string>> = {
  "clean-up": "0 8 * * *",
  "contract-visits": "0 6 * * *",
  "visit-reminders": "0 * * * *",
  "held-invoices": "* * * * *",
  "check-online-payments": "*/10 * * * *",
};
export type JobName = keyof JobData;

export type JobHandlers = {
  [N in JobName]: (
    data: JobData[N],
    run: { lastTry: boolean },
  ) => Promise<void>;
};

export type JobQueue = {
  /**
   * Adds a job. Pass the open transaction: the job then exists only if the
   * change it belongs to was saved.
   */
  send<N extends JobName>(
    executor: Executor,
    name: N,
    data: JobData[N],
    options?: { afterSeconds?: number },
  ): Promise<void>;
};

/** Tries after about 30 s, 1 min, 2 min and 4 min, then gives up. */
const RETRY = { retryLimit: 4, retryDelay: 30, retryBackoff: true };

/** Runs jobs from PostgreSQL, so nothing is lost when the server restarts. */
export function createPgBossQueue(databaseUrl: string, logger: Logger) {
  const boss = new PgBoss({
    connectionString: databaseUrl,
    max: 3,
    application_name: "gator-grease-jobs",
  });
  boss.on("error", (error) =>
    logger.error({ error: error.message }, "job queue error"),
  );

  return {
    async send(executor, name, data, options = {}) {
      await boss.send(name, data, {
        db: fromDrizzle(executor, sql),
        ...(options.afterSeconds && { startAfter: options.afterSeconds }),
      });
    },

    async start(handlers: JobHandlers): Promise<void> {
      await boss.start();
      for (const name of Object.keys(handlers) as JobName[]) {
        await boss.createQueue(name, RETRY);
        await boss.updateQueue(name, RETRY);
        const handler = handlers[name] as JobHandlers["deliver-message"];
        await boss.work(
          name,
          { includeMetadata: true, pollingIntervalSeconds: 2 },
          async ([job]) => {
            if (!job) return;
            await handler(job.data as JobData["deliver-message"], {
              lastTry: job.retryCount >= job.retryLimit,
            });
          },
        );
      }
      for (const [name, cron] of Object.entries(SCHEDULES)) {
        await boss.schedule(name, cron, {});
      }
    },

    async stop(): Promise<void> {
      await boss.stop({ graceful: true, timeout: 10_000 });
    },
  } satisfies JobQueue & Record<string, unknown>;
}
