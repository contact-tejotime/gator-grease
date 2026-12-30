import type { AppContext } from "../context.ts";
import { removeExpiredLogins } from "../modules/auth/sessions.ts";
import { planContractVisits } from "../modules/contracts/service.ts";
import { sendHeldInvoices } from "../modules/invoices/service.ts";
import {
  checkOnlinePayments,
  closePayPages,
  handleNews,
  settlePayment,
  tellOfDecline,
} from "../modules/online/service.ts";
import { sendVisitReminders } from "../modules/scheduling/reminders.ts";
import type { JobHandlers } from "./queue.ts";

/** What each job in the background does. */
export function createJobHandlers(context: AppContext): JobHandlers {
  const { logger, messenger } = context;
  /** Logs how many, unless there was nothing to do. */
  const count = async (what: string, work: Promise<number>) => {
    const done = await work;
    if (done > 0) logger.info({ count: done }, what);
  };
  return {
    "deliver-message": ({ messageId }, { lastTry }) =>
      messenger.deliver(messageId, lastTry),
    "clean-up": () => removeExpiredLogins(context),
    "contract-visits": () =>
      count("contract visits planned", planContractVisits(context)),
    "visit-reminders": () =>
      count("visit reminders sent", sendVisitReminders(context)),
    "held-invoices": () =>
      count("held invoices sent", sendHeldInvoices(context)),
    "stripe-news": ({ news }) => handleNews(context, news),
    "check-online-payments": () =>
      count("online payments looked at", checkOnlinePayments(context)),
    "close-pay-pages": ({ invoiceId }) => closePayPages(context, invoiceId),
    "charge-saved-card": ({ onlinePaymentId }) =>
      settlePayment(context, onlinePaymentId),
    "payment-declined": ({ onlinePaymentId }) =>
      tellOfDecline(context, onlinePaymentId),
    "forget-card": async ({ stripeCardId }) =>
      context.stripe?.removeCard(stripeCardId),
  };
}
