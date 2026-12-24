import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  frequency,
  jobCategory,
  preferredTime,
  savedViews,
} from "../../db/schema/index.ts";
import { sendDownload } from "../../http/download.ts";
import { access, route } from "../../http/route.ts";
import { DOCUMENT } from "../../http/upload.ts";
import {
  cents,
  gallons,
  hasChanges,
  idParams,
  optionalEmail,
  optionalMobileNumber,
  optionalText,
  pageNumber,
  requiredText,
} from "../../http/validation.ts";
import { notFound } from "../../lib/errors.ts";
import { makeQuoteLink, sendQuote } from "../quotes/service.ts";
import {
  addDocument,
  closeJob,
  makeWorkOrder,
  sendOfficeMessage,
} from "./actions.ts";
import { readDiary, writeDiary } from "./diary.ts";
import { exportJobs, JOB_VIEWS, listJobs, PERIODS } from "./list.ts";
import {
  createJob,
  readJob,
  requireJob,
  saveLines,
  updateJob,
} from "./service.ts";

const office = access.roles("owner", "office");

const jobFields = z.strictObject({
  locationId: z.uuid("Choose a location."),
  templateId: z.uuid("Choose a job template."),
  category: z.enum(jobCategory.enumValues),
  frequency: z.enum(frequency.enumValues).nullable(),
  description: requiredText("Enter what the customer reads.", 500),
  instructions: optionalText(4000),
  poNumber: optionalText(60),
  preferredTime: z.enum(preferredTime.enumValues).nullable(),
  durationMinutes: z
    .int()
    .min(15, "Use at least 15 minutes.")
    .max(1440, "Use at most 24 hours."),
  estimatedGallons: gallons,
});

export const lineFields = z
  .array(
    z.strictObject({
      priceItemId: z.uuid().nullable().default(null),
      description: requiredText("Enter what the customer reads."),
      quantity: z.int("Enter a whole number.").min(1).max(999),
      unitPriceCents: cents,
    }),
  )
  .max(50, "Use at most 50 lines.");

const listQuery = z.object({
  view: z.enum(JOB_VIEWS).default("all"),
  period: z.enum(PERIODS).default("30"),
  county: optionalText().default(null),
  customer: z.uuid().nullable().default(null),
  technician: z.uuid().nullable().default(null),
  q: optionalText().default(null),
});

export const jobRoutes = [
  route({
    method: "get",
    path: "/jobs",
    access: office,
    query: listQuery.extend({ page: pageNumber }),
    handler: ({ context, user, query: { customer, technician, ...query } }) =>
      listJobs(context, user.companyId, {
        ...query,
        customerId: customer,
        technicianId: technician,
      }),
  }),
  route({
    method: "get",
    path: "/jobs/export.csv",
    access: office,
    query: listQuery,
    handler: async ({
      context,
      user,
      query: { customer, technician, ...query },
      response,
    }) =>
      sendDownload(response, {
        name: "jobs.csv",
        type: "text/csv; charset=utf-8",
        attachment: true,
        data: await exportJobs(context, user.companyId, {
          ...query,
          customerId: customer,
          technicianId: technician,
        }),
      }),
  }),
  route({
    method: "post",
    path: "/jobs",
    access: office,
    body: jobFields.partial().required({ locationId: true }),
    status: 201,
    handler: ({ context, user, body }) => createJob(context, user, body),
  }),
  route({
    method: "get",
    path: "/jobs/:id",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      readJob(context, user.companyId, params.id),
  }),
  route({
    method: "patch",
    path: "/jobs/:id",
    access: office,
    params: idParams,
    body: jobFields.partial().refine(hasChanges, "Nothing to change."),
    handler: ({ context, user, params, body }) =>
      updateJob(context, user, params.id, body),
  }),
  route({
    method: "put",
    path: "/jobs/:id/lines",
    access: office,
    params: idParams,
    body: z.strictObject({ lines: lineFields }),
    handler: ({ context, user, params, body }) =>
      saveLines(context, user, params.id, body.lines),
  }),
  route({
    method: "post",
    path: "/jobs/:id/send-quote",
    access: office,
    params: idParams,
    body: z.strictObject({
      email: optionalEmail,
      mobile: optionalMobileNumber,
    }),
    handler: ({ context, user, params, body }) =>
      sendQuote(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/jobs/:id/quote-link",
    access: office,
    params: idParams,
    handler: async ({ context, user, params }) => {
      await requireJob(context.db, user.companyId, params.id);
      return makeQuoteLink(context, user, params.id);
    },
  }),
  route({
    method: "post",
    path: "/jobs/:id/make-work-order",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      makeWorkOrder(context, user, params.id),
  }),
  route({
    method: "post",
    path: "/jobs/:id/unsuccessful",
    access: office,
    params: idParams,
    body: z.strictObject({ reason: requiredText("Say why.", 500) }),
    handler: ({ context, user, params, body }) =>
      closeJob(context, user, params.id, "unsuccessful", body.reason),
  }),
  route({
    method: "post",
    path: "/jobs/:id/cancel",
    access: office,
    params: idParams,
    body: z.strictObject({ reason: optionalText(500).default(null) }),
    handler: ({ context, user, params, body }) =>
      closeJob(context, user, params.id, "cancelled", body.reason),
  }),
  route({
    method: "post",
    path: "/jobs/:id/message",
    access: office,
    params: idParams,
    body: z.strictObject({
      channel: z.enum(["email", "text"]),
      to: z.enum(["billing", "site"]),
      text: requiredText("Type the message.", 1000),
    }),
    handler: ({ context, user, params, body }) =>
      sendOfficeMessage(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/jobs/:id/documents",
    access: office,
    params: idParams,
    upload: DOCUMENT,
    status: 201,
    handler: ({ context, user, params, file }) =>
      addDocument(context, user, params.id, file),
  }),
  route({
    method: "get",
    path: "/jobs/:id/diary",
    access: office,
    params: idParams,
    handler: async ({ context, user, params }) => {
      await requireJob(context.db, user.companyId, params.id);
      return { entries: await readDiary(context.db, params.id) };
    },
  }),
  route({
    method: "post",
    path: "/jobs/:id/diary",
    access: office,
    params: idParams,
    body: z.strictObject({ text: requiredText("Type a note.", 2000) }),
    handler: async ({ context, user, params, body }) => {
      await requireJob(context.db, user.companyId, params.id);
      await writeDiary(context, context.db, {
        companyId: user.companyId,
        jobId: params.id,
        kind: "note",
        author: user,
        text: body.text,
      });
    },
  }),

  route({
    method: "get",
    path: "/saved-views",
    access: office,
    query: z.object({ page: z.string().max(40) }),
    handler: async ({ context, user, query }) => ({
      views: await context.db
        .select({
          id: savedViews.id,
          name: savedViews.name,
          query: savedViews.query,
        })
        .from(savedViews)
        .where(
          and(eq(savedViews.userId, user.id), eq(savedViews.page, query.page)),
        )
        .orderBy(asc(savedViews.createdAt)),
    }),
  }),
  route({
    method: "post",
    path: "/saved-views",
    access: office,
    body: z.strictObject({
      page: z.string().min(1).max(40),
      name: requiredText("Enter a name.", 40),
      query: z.string().max(1000),
    }),
    status: 201,
    handler: async ({ context, user, body }) => {
      const [view] = await context.db
        .insert(savedViews)
        .values({ ...body, companyId: user.companyId, userId: user.id })
        .returning({ id: savedViews.id });
      return view;
    },
  }),
  route({
    method: "delete",
    path: "/saved-views/:id",
    access: office,
    params: idParams,
    handler: async ({ context, user, params }) => {
      const removed = await context.db
        .delete(savedViews)
        .where(
          and(eq(savedViews.id, params.id), eq(savedViews.userId, user.id)),
        )
        .returning({ id: savedViews.id });
      if (removed.length === 0) throw notFound("This view does not exist.");
    },
  }),
];
