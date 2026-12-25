import { z } from "zod";
import { preferredTime } from "../../db/schema/index.ts";
import { sendDownload } from "../../http/download.ts";
import { access, route } from "../../http/route.ts";
import { idParams, requiredText } from "../../http/validation.ts";
import { WRITE_LIMIT } from "../quotes/routes.ts";
import {
  closeServiceRequest,
  convertServiceRequest,
  createServiceRequest,
  listServiceRequests,
  REQUEST_VIEWS,
} from "./requests.ts";
import {
  choosePortalTime,
  listPortalHistory,
  listPortalInvoices,
  listPortalQuotes,
  openPortalInvoice,
  openPortalQuote,
  readOverview,
  readPortalInvoicePdf,
  readPortalManifest,
  readPortalReport,
  readPortalTimes,
} from "./service.ts";
import { openViewAs, startViewAs } from "./view-as.ts";

const office = access.roles("owner", "office");
const customer = access.roles("customer");

export const portalRoutes = [
  /* ---------- The customer, logged in ---------- */
  route({
    method: "get",
    path: "/portal/overview",
    access: customer,
    handler: ({ context, user }) => readOverview(context, user),
  }),
  route({
    method: "get",
    path: "/portal/quotes",
    access: customer,
    handler: ({ context, user }) => listPortalQuotes(context, user),
  }),
  route({
    method: "get",
    path: "/portal/quotes/:id/open",
    access: customer,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      response.redirect(303, await openPortalQuote(context, user, params.id));
    },
  }),
  route({
    method: "get",
    path: "/portal/invoices",
    access: customer,
    handler: ({ context, user }) => listPortalInvoices(context, user),
  }),
  route({
    method: "get",
    path: "/portal/invoices/:id/open",
    access: customer,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      response.redirect(303, await openPortalInvoice(context, user, params.id));
    },
  }),
  route({
    method: "get",
    path: "/portal/invoices/:id/pdf",
    access: customer,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      await sendDownload(
        response,
        await readPortalInvoicePdf(context, user, params.id),
      );
    },
  }),
  route({
    method: "get",
    path: "/portal/history",
    access: customer,
    handler: ({ context, user }) => listPortalHistory(context, user),
  }),
  route({
    method: "get",
    path: "/portal/jobs/:id/report",
    access: customer,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      const pdf = await readPortalReport(context, user, params.id);
      await sendDownload(response, { ...pdf, type: "application/pdf" });
    },
  }),
  route({
    method: "get",
    path: "/portal/jobs/:id/manifest",
    access: customer,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      const pdf = await readPortalManifest(context, user, params.id);
      await sendDownload(response, { ...pdf, type: "application/pdf" });
    },
  }),
  route({
    method: "get",
    path: "/portal/jobs/:id/times",
    access: customer,
    params: idParams,
    handler: ({ context, user, params }) =>
      readPortalTimes(context, user, params.id),
  }),
  route({
    method: "post",
    path: "/portal/jobs/:id/times",
    access: customer,
    params: idParams,
    body: z.strictObject({ offerId: z.uuid("Choose one of the times.") }),
    handler: ({ context, user, params, body }) =>
      choosePortalTime(context, user, params.id, body.offerId),
  }),
  route({
    method: "post",
    path: "/portal/service-requests",
    access: customer,
    status: 201,
    body: z.strictObject({
      locationId: z.uuid("Choose one of your locations."),
      note: requiredText("Say what you need.", 2000),
      preferredTime: z
        .enum(preferredTime.enumValues, "Choose a time of day.")
        .nullable()
        .default(null),
      urgent: z.boolean().default(false),
    }),
    handler: ({ context, user, body }) =>
      createServiceRequest(context, user, body),
  }),

  /* ---------- The office ---------- */
  route({
    method: "get",
    path: "/service-requests",
    access: office,
    query: z.object({ view: z.enum(REQUEST_VIEWS).default("new") }),
    handler: ({ context, user, query }) =>
      listServiceRequests(context, user.companyId, query.view),
  }),
  route({
    method: "post",
    path: "/service-requests/:id/convert",
    access: office,
    params: idParams,
    status: 201,
    handler: ({ context, user, params }) =>
      convertServiceRequest(context, user, params.id),
  }),
  route({
    method: "post",
    path: "/service-requests/:id/close",
    access: office,
    params: idParams,
    body: z.strictObject({
      reason: requiredText("Say why it is closed.", 500),
    }),
    handler: ({ context, user, params, body }) =>
      closeServiceRequest(context, user, params.id, body.reason),
  }),
  route({
    method: "post",
    path: "/customers/:id/view-as",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      startViewAs(context, user, params.id),
  }),

  /* ---------- The office's link into the portal ---------- */
  route({
    method: "get",
    path: "/auth/view-as/:token",
    access: access.link,
    limits: WRITE_LIMIT,
    // Opened in a browser: a cut-off link also ends on the page that says so.
    params: z.object({ token: z.string().max(200) }),
    handler: ({ context, params, response }) =>
      openViewAs(context, params.token, response),
  }),
];
