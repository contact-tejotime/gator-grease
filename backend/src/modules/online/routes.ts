import { z } from "zod";
import { access, route } from "../../http/route.ts";
import { idParams, requiredText } from "../../http/validation.ts";
import { startPublicPayment } from "../invoices/public.ts";
import { readInvoice } from "../invoices/service.ts";
import { makeTechPayLink } from "../invoices/tech.ts";
import { ownCustomer, refuseReadOnly } from "../portal/service.ts";
import { linkParams, WRITE_LIMIT } from "../quotes/routes.ts";
import { removeSavedCard } from "./cards.ts";
import { refundPayment } from "./money-back.ts";
import { chargeNow, closeProblem } from "./service.ts";

const admin = access.roles("admin");

export const onlineRoutes = [
  /* ---------- The customer's link ---------- */
  route({
    method: "post",
    path: "/public/invoices/:token/checkout",
    access: access.link,
    limits: WRITE_LIMIT,
    params: linkParams,
    body: z.strictObject({ saveCard: z.boolean().default(false) }),
    handler: ({ context, params, body }) =>
      startPublicPayment(context, params.token, body),
  }),

  /* ---------- The technician on site ---------- */
  route({
    method: "post",
    path: "/tech/jobs/:id/payment/link",
    access: access.roles("technician"),
    params: idParams,
    handler: ({ context, user, params }) =>
      makeTechPayLink(context, user, params.id),
  }),

  /* ---------- The office ---------- */
  route({
    method: "post",
    path: "/invoices/:id/charge-card",
    access: admin,
    params: idParams,
    handler: async ({ context, user, params }) => {
      await chargeNow(context, user, params.id);
      return readInvoice(context, user.companyId, params.id);
    },
  }),
  route({
    method: "post",
    path: "/invoices/:id/refunds",
    access: admin,
    params: idParams,
    status: 201,
    body: z.strictObject({
      onlinePaymentId: z.uuid(),
      amountCents: z
        .int("Enter an amount.")
        .min(1, "Enter an amount above $0.")
        .max(100_000_000, "This amount is too high."),
      reason: requiredText("Say why you give it back.", 200),
    }),
    handler: async ({ context, user, params, body }) => {
      await refundPayment(context, user, params.id, body);
      return readInvoice(context, user.companyId, params.id);
    },
  }),
  route({
    method: "post",
    path: "/online-payments/:id/close-problem",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      closeProblem(context, user, params.id),
  }),
  route({
    method: "delete",
    path: "/customers/:id/saved-card",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      removeSavedCard(context, user, params.id),
  }),

  /* ---------- The customer, logged in ---------- */
  route({
    method: "delete",
    path: "/portal/saved-card",
    access: access.roles("customer"),
    handler: ({ context, user }) => {
      refuseReadOnly(user);
      return removeSavedCard(context, user, ownCustomer(user));
    },
  }),
];
