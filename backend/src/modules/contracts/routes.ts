import { z } from "zod";
import {
  contractBooking,
  frequency,
  jobCategory,
} from "../../db/schema/index.ts";
import { access, route } from "../../http/route.ts";
import { DOCUMENT } from "../../http/upload.ts";
import {
  calendarDate,
  clockTime,
  hasChanges,
  idParams,
  optionalText,
} from "../../http/validation.ts";
import { lineFields } from "../jobs/routes.ts";
import {
  CONTRACT_VIEWS,
  createContract,
  endContract,
  listContracts,
  listDueVisits,
  monthLoad,
  previewContract,
  readContract,
  renewContract,
  requestCancel,
  saveAgreement,
  updateContract,
} from "./service.ts";

const office = access.roles("owner", "office");

const percent = z
  .int("Enter whole percent.")
  .min(0, "Enter 0 or more.")
  .max(100, "Use at most 100.");

const contractFields = z.strictObject({
  locationId: z.uuid("Choose a location."),
  templateId: z.uuid("Choose a job template.").nullable(),
  frequency: z.enum(frequency.enumValues, "Choose how often."),
  booking: z.enum(contractBooking.enumValues),
  startsOn: calendarDate,
  renewsOn: calendarDate.nullable(),
  yearlyIncreasePercent: percent,
  signedOn: calendarDate.nullable(),
  visitTime: clockTime,
  durationMinutes: z
    .int()
    .min(15, "Use at least 15 minutes.")
    .max(600, "Use at most 10 hours.")
    .nullable(),
  technicianId: z.uuid("Choose a technician.").nullable(),
  category: z.enum(jobCategory.enumValues).nullable(),
  lines: lineFields.nullable(),
  notes: optionalText(2000),
});

const listQuery = z.object({
  view: z.enum(CONTRACT_VIEWS).default("all"),
  frequency: z.enum(frequency.enumValues).nullable().default(null),
  q: optionalText().default(null),
  customer: z.uuid().nullable().default(null),
});

export const contractRoutes = [
  route({
    method: "get",
    path: "/contracts",
    access: office,
    query: listQuery,
    handler: ({ context, user, query: { customer, ...query } }) =>
      listContracts(context, user.companyId, {
        ...query,
        customerId: customer,
      }),
  }),
  route({
    method: "get",
    path: "/contracts/due",
    access: office,
    handler: ({ context, user }) => listDueVisits(context, user.companyId),
  }),
  route({
    method: "get",
    path: "/contracts/month-load",
    access: office,
    query: z.object({
      month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month."),
    }),
    handler: ({ context, user, query }) =>
      monthLoad(context, user.companyId, query.month),
  }),
  route({
    method: "post",
    path: "/contracts/preview",
    access: office,
    body: z.strictObject({
      startsOn: calendarDate,
      frequency: z.enum(frequency.enumValues, "Choose how often."),
      renewsOn: calendarDate.nullable().default(null),
    }),
    handler: ({ body }) => Promise.resolve(previewContract(body)),
  }),
  route({
    method: "post",
    path: "/contracts",
    access: office,
    body: contractFields.partial().required({
      locationId: true,
      frequency: true,
      startsOn: true,
    }),
    status: 201,
    handler: ({ context, user, body }) =>
      createContract(context, user, {
        templateId: null,
        booking: "flexible",
        renewsOn: null,
        yearlyIncreasePercent: 0,
        signedOn: null,
        visitTime: "08:00",
        durationMinutes: null,
        technicianId: null,
        category: null,
        lines: null,
        notes: null,
        ...body,
      }),
  }),
  route({
    method: "get",
    path: "/contracts/:id",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      readContract(context, user.companyId, params.id),
  }),
  route({
    method: "patch",
    path: "/contracts/:id",
    access: office,
    params: idParams,
    body: contractFields
      .omit({ locationId: true, startsOn: true })
      .extend({ nextVisitOn: calendarDate })
      .partial()
      .refine(hasChanges, "Nothing to change."),
    handler: ({ context, user, params, body }) =>
      updateContract(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/contracts/:id/renew",
    access: office,
    params: idParams,
    body: z
      .strictObject({ increasePercent: percent.nullable().default(null) })
      .default({ increasePercent: null }),
    handler: ({ context, user, params, body }) =>
      renewContract(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/contracts/:id/cancel-request",
    access: office,
    params: idParams,
    body: z
      .strictObject({ note: optionalText(500).default(null) })
      .default({ note: null }),
    handler: ({ context, user, params, body }) =>
      requestCancel(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/contracts/:id/end",
    access: office,
    params: idParams,
    body: z
      .strictObject({ reason: optionalText(500).default(null) })
      .default({ reason: null }),
    handler: ({ context, user, params, body }) =>
      endContract(context, user, params.id, body),
  }),
  route({
    method: "put",
    path: "/contracts/:id/agreement",
    access: office,
    params: idParams,
    upload: DOCUMENT,
    handler: ({ context, user, params, file }) =>
      saveAgreement(context, user, params.id, file),
  }),
];
