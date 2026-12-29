import { z } from "zod";
import { sendDownload } from "../../http/download.ts";
import { access, route } from "../../http/route.ts";
import {
  calendarDate,
  cents,
  hasChanges,
  idParams,
  optionalEmail,
  optionalMobileNumber,
  optionalText,
  queryFlag,
  requiredText,
} from "../../http/validation.ts";
import { READ_LIMIT, WRITE_LIMIT, linkParams } from "../quotes/routes.ts";
import {
  payPublicInvoice,
  readPublicInvoice,
  readPublicInvoicePdf,
  readPublicReport,
} from "./public.ts";
import {
  createInvoice,
  listInvoices,
  readInvoice,
  readInvoicePdf,
  readyToInvoice,
  recordPayment,
  releaseReports,
  remindInvoice,
  sendInvoice,
  updateInvoice,
  voidInvoice,
} from "./service.ts";
import {
  ON_SITE_METHODS,
  readTechPayment,
  skipTechPayment,
  takeTechPayment,
} from "./tech.ts";

const admin = access.roles("admin");
const technician = access.roles("technician");

const INVOICE_VIEWS = [
  "unpaid",
  "overdue",
  "draft",
  "paid",
  "void",
  "all",
] as const;

const amount = z
  .int("Enter an amount.")
  .min(1, "Enter an amount above $0.")
  .max(100_000_000, "This amount is too high.");

const sendFields = z.strictObject({
  email: optionalEmail,
  mobile: optionalMobileNumber,
});

const invoiceLine = z.strictObject({
  jobId: z.uuid().nullable().default(null),
  description: requiredText("Enter what the customer reads."),
  quantity: z.int("Enter a whole number.").min(1).max(999),
  unitPriceCents: cents,
});

export const invoiceRoutes = [
  route({
    method: "get",
    path: "/invoices",
    access: admin,
    query: z.object({
      view: z.enum(INVOICE_VIEWS).default("unpaid"),
      customer: z.uuid().nullable().default(null),
      q: optionalText(100).default(null),
    }),
    handler: ({ context, user, query }) =>
      listInvoices(context, user.companyId, {
        view: query.view,
        customerId: query.customer ?? undefined,
        q: query.q ?? undefined,
      }),
  }),
  route({
    method: "get",
    path: "/invoices/ready",
    access: admin,
    handler: ({ context, user }) => readyToInvoice(context, user.companyId),
  }),
  route({
    method: "post",
    path: "/invoices",
    access: admin,
    status: 201,
    body: z.strictObject({
      customerId: z.uuid("Choose a customer."),
      jobIds: z
        .array(z.uuid())
        .min(1, "Choose at least one job.")
        .max(50, "Choose at most 50 jobs."),
    }),
    handler: ({ context, user, body }) => createInvoice(context, user, body),
  }),
  route({
    method: "get",
    path: "/invoices/:id",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      readInvoice(context, user.companyId, params.id),
  }),
  route({
    method: "patch",
    path: "/invoices/:id",
    access: admin,
    params: idParams,
    body: z
      .strictObject({
        lines: z
          .array(invoiceLine)
          .min(1, "Keep at least one line.")
          .max(80, "Use at most 80 lines.")
          .optional(),
        note: optionalText(1000).optional(),
      })
      .refine(hasChanges, "Change something first."),
    handler: ({ context, user, params, body }) =>
      updateInvoice(context, user, params.id, body),
  }),
  route({
    method: "get",
    path: "/invoices/:id/pdf",
    access: admin,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      const pdf = await readInvoicePdf(context, user.companyId, params.id);
      await sendDownload(response, pdf);
    },
  }),
  route({
    method: "post",
    path: "/invoices/:id/send",
    access: admin,
    params: idParams,
    body: sendFields,
    handler: ({ context, user, params, body }) =>
      sendInvoice(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/invoices/:id/remind",
    access: admin,
    params: idParams,
    body: sendFields,
    handler: ({ context, user, params, body }) =>
      remindInvoice(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/invoices/:id/void",
    access: admin,
    params: idParams,
    body: z.strictObject({
      reason: requiredText("Say why it is voided.", 500),
    }),
    handler: ({ context, user, params, body }) =>
      voidInvoice(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/invoices/:id/payments",
    access: admin,
    params: idParams,
    status: 201,
    body: z.strictObject({
      amountCents: amount,
      method: z.enum(
        ["cash", "check", "bank_transfer", "card"],
        "Choose how it was paid.",
      ),
      paidOn: calendarDate,
      reference: optionalText(100).default(null),
      note: optionalText(1000).default(null),
    }),
    handler: ({ context, user, params, body }) =>
      recordPayment(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/invoices/:id/release-report",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      releaseReports(context, user, params.id),
  }),

  /* ---------- The technician on site ---------- */

  route({
    method: "get",
    path: "/tech/jobs/:id/payment",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      readTechPayment(context, user, params.id),
  }),
  route({
    method: "post",
    path: "/tech/jobs/:id/payment",
    access: technician,
    params: idParams,
    body: z.strictObject({
      method: z.enum(ON_SITE_METHODS, "Choose how the customer paid."),
      amountCents: amount,
      reference: optionalText(100).default(null),
    }),
    handler: ({ context, user, params, body }) =>
      takeTechPayment(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/tech/jobs/:id/payment/skip",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      skipTechPayment(context, user, params.id),
  }),

  /* ---------- The customer's link ---------- */

  route({
    method: "get",
    path: "/public/invoices/:token",
    access: access.link,
    limits: READ_LIMIT,
    params: linkParams,
    query: z.object({ check: queryFlag }),
    handler: ({ context, params, query }) =>
      readPublicInvoice(context, params.token, query.check),
  }),
  route({
    method: "post",
    path: "/public/invoices/:token/pay",
    access: access.link,
    limits: WRITE_LIMIT,
    params: linkParams,
    handler: ({ context, params }) => payPublicInvoice(context, params.token),
  }),
  route({
    method: "get",
    path: "/public/invoices/:token/pdf",
    access: access.link,
    limits: READ_LIMIT,
    params: linkParams,
    handler: async ({ context, params, response }) => {
      const pdf = await readPublicInvoicePdf(context, params.token);
      await sendDownload(response, { ...pdf, type: "application/pdf" });
    },
  }),
  route({
    method: "get",
    path: "/public/invoices/:token/report",
    access: access.link,
    limits: READ_LIMIT,
    params: linkParams,
    query: z.object({ jobId: z.uuid() }),
    handler: async ({ context, params, query, response }) => {
      const pdf = await readPublicReport(context, params.token, query.jobId);
      await sendDownload(response, { ...pdf, type: "application/pdf" });
    },
  }),
];
