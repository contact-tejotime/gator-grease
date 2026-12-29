import express, { type Express } from "express";
import type { AppContext } from "../../context.ts";
import { badRequest, notFound } from "../../lib/errors.ts";
import { StripeProblem, type StripeNews } from "./stripe.ts";

/** Below /api/v1. The README tells which address to type in at Stripe. */
export const WEBHOOK_PATH = "/public/stripe/webhook";

/**
 * Stripe's messages. Only a message with Stripe's signature counts, and the
 * signature covers the exact bytes, so this runs before the JSON parser. The
 * work itself waits in the queue: Stripe wants a quick answer, and sends a
 * message again when it gets none.
 */
export function mountStripeWebhook(
  app: Express,
  context: AppContext,
  prefix: string,
): void {
  app.post(
    prefix + WEBHOOK_PATH,
    (_request, response, next) => {
      response.locals.route = prefix + WEBHOOK_PATH;
      next();
    },
    express.raw({ type: "application/json", limit: "500kb" }),
    async (request, response) => {
      const { config, db, queue, stripe } = context;
      if (!stripe || !config.stripe?.webhookSecret) {
        throw notFound("This address does not exist.");
      }
      const wrong = badRequest(
        "This message does not carry Stripe's signature.",
        undefined,
        "bad_signature",
      );
      const body: unknown = request.body;
      const signature = request.get("stripe-signature");
      if (!signature || !Buffer.isBuffer(body)) throw wrong;
      let news: StripeNews | null;
      try {
        news = stripe.readNews(body, signature);
      } catch (error) {
        if (error instanceof StripeProblem) throw wrong;
        throw error;
      }
      if (news) await queue.send(db, "stripe-news", { news });
      response.json({ received: true });
    },
  );
}
