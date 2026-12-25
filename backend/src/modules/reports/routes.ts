import { z } from "zod";
import { answerType, photoStage } from "../../db/schema/index.ts";
import { sendDownload } from "../../http/download.ts";
import { access, route } from "../../http/route.ts";
import { PHOTO, type UploadRule } from "../../http/upload.ts";
import {
  gallons,
  idParams,
  optionalText,
  requiredText,
} from "../../http/validation.ts";
import { requireJob } from "../jobs/service.ts";
import {
  addForm,
  duplicateForm,
  exportForm,
  listForms,
  readForm,
  removeForm,
  saveForm,
} from "./forms.ts";
import {
  addOfficePhoto,
  addTechPhoto,
  completeVisit,
  confirmTrapSize,
  officeReportPdf,
  readJobPhotos,
  readJobReport,
  readSummary,
  readTechReport,
  removePhoto,
  saveAnswer,
  saveDamageNote,
  saveSignature,
  updatePhoto,
  zipJobPhotos,
} from "./service.ts";

const office = access.roles("owner", "office");
const owner = access.roles("owner");
const technician = access.roles("technician");

/** A drawn signature: the PNG of the signature pad. */
const SIGNATURE: UploadRule = { types: ["image/png"], maxMegabytes: 1 };

const questionFields = z.strictObject({
  key: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,40}$/, "Use letters, numbers and _ only.")
    .nullable()
    .default(null),
  text: requiredText("Type the question.", 200),
  type: z.enum(answerType.enumValues, "Choose an answer type."),
  required: z.boolean().default(true),
  help: optionalText(400).default(null),
  choices: z
    .array(requiredText("Type the option.", 200))
    .max(20, "Use at most 20 options.")
    .default([]),
  skipIfKey: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .default(null)
    .transform((value) => value || null),
  skipIfValue: optionalText(200).default(null),
});

const formFields = z.strictObject({
  name: requiredText("Name the form.", 120),
  badge: requiredText("Type the badge jobs show.", 40),
  questions: z
    .array(questionFields)
    .min(1, "Add at least one question.")
    .max(80, "Use at most 80 questions."),
});

/** An answer: text, a number, or the ticked options. Null clears it. */
const answerValue = z.union([
  z.string().max(4000, "Use at most 4,000 characters."),
  z.number(),
  z.array(z.string().max(200)).max(20),
  z.null(),
]);

const photoQuery = z.object({
  questionId: z.uuid().optional(),
  stage: z.enum(photoStage.enumValues).optional(),
  caption: optionalText(120).optional(),
  takenAt: z.iso.datetime({ offset: true }).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
});

export const reportRoutes = [
  /* ---------- Forms builder ---------- */
  route({
    method: "get",
    path: "/forms",
    access: office,
    handler: ({ context, user }) => listForms(context.db, user.companyId),
  }),
  route({
    method: "post",
    path: "/forms",
    access: owner,
    body: formFields.partial({ badge: true, questions: true }),
    status: 201,
    handler: ({ context, user, body }) => addForm(context, user, body),
  }),
  route({
    method: "get",
    path: "/forms/:id",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      readForm(context.db, user.companyId, params.id),
  }),
  route({
    method: "put",
    path: "/forms/:id",
    access: owner,
    params: idParams,
    body: formFields,
    handler: ({ context, user, params, body }) =>
      saveForm(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/forms/:id/duplicate",
    access: owner,
    params: idParams,
    body: z.strictObject({ name: requiredText("Name the copy.", 120) }),
    status: 201,
    handler: ({ context, user, params, body }) =>
      duplicateForm(context, user, params.id, body.name),
  }),
  route({
    method: "delete",
    path: "/forms/:id",
    access: owner,
    params: idParams,
    handler: ({ context, user, params }) =>
      removeForm(context, user, params.id),
  }),
  route({
    method: "get",
    path: "/forms/:id/export",
    access: office,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      const form = await exportForm(context.db, user.companyId, params.id);
      await sendDownload(response, {
        name: `${form.name}.json`,
        type: "application/json; charset=utf-8",
        attachment: true,
        data: `${JSON.stringify(form, null, 2)}\n`,
      });
    },
  }),

  /* ---------- The report on the technician's phone ---------- */
  route({
    method: "get",
    path: "/tech/jobs/:id/report",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      readTechReport(context, user, params.id),
  }),
  route({
    method: "put",
    path: "/tech/jobs/:id/report/answers/:questionId",
    access: technician,
    params: z.object({ id: z.uuid(), questionId: z.uuid() }),
    body: z.strictObject({ value: answerValue }),
    handler: ({ context, user, params, body }) =>
      saveAnswer(context, user, params.id, params.questionId, body.value),
  }),
  route({
    method: "put",
    path: "/tech/jobs/:id/damage-notes/:stage",
    access: technician,
    params: z.object({ id: z.uuid(), stage: z.enum(["before", "after"]) }),
    body: z.strictObject({
      damageSeen: z.boolean("Say whether there is damage."),
      description: optionalText(1000).default(null),
      photoIds: z.array(z.uuid()).max(40).default([]),
    }),
    handler: ({ context, user, params, body }) =>
      saveDamageNote(context, user, params.id, params.stage, body),
  }),
  route({
    method: "post",
    path: "/tech/jobs/:id/photos",
    access: technician,
    params: idParams,
    query: photoQuery,
    upload: PHOTO,
    status: 201,
    handler: ({ context, user, params, query, file }) =>
      addTechPhoto(context, user, params.id, query, file),
  }),
  route({
    method: "patch",
    path: "/tech/photos/:id",
    access: technician,
    params: idParams,
    body: z.strictObject({ caption: optionalText(120) }),
    handler: ({ context, user, params, body }) =>
      updatePhoto(context, user, params.id, body),
  }),
  route({
    method: "delete",
    path: "/tech/photos/:id",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      removePhoto(context, user, params.id),
  }),
  route({
    method: "post",
    path: "/tech/traps/:id/confirm-size",
    access: technician,
    params: idParams,
    body: z.strictObject({
      capacityGallons: gallons.min(1, "Enter the size in gallons."),
    }),
    handler: ({ context, user, params, body }) =>
      confirmTrapSize(context, user, params.id, body.capacityGallons),
  }),
  route({
    method: "put",
    path: "/tech/jobs/:id/signatures/:role",
    access: technician,
    params: z.object({ id: z.uuid(), role: z.enum(["hauler", "customer"]) }),
    query: z.object({ name: requiredText("Type the name of who signs.", 120) }),
    upload: SIGNATURE,
    handler: ({ context, user, params, query, file }) =>
      saveSignature(context, user, params.id, params.role, query.name, file),
  }),
  route({
    method: "post",
    path: "/tech/jobs/:id/complete",
    access: technician,
    params: idParams,
    body: z.strictObject({
      openForBusiness: z.boolean("Say whether the restaurant was open."),
      /** The customer pays now: the invoice waits for the payment screen. */
      takePayment: z.boolean().default(false),
    }),
    handler: ({ context, user, params, body }) =>
      completeVisit(context, user, params.id, body),
  }),
  route({
    method: "get",
    path: "/tech/jobs/:id/summary",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      readSummary(context, user, params.id),
  }),

  /* ---------- What the office sees ---------- */
  route({
    method: "get",
    path: "/jobs/:id/report",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      readJobReport(context, user.companyId, params.id),
  }),
  route({
    method: "get",
    path: "/jobs/:id/report/pdf",
    access: office,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      const pdf = await officeReportPdf(context, user.companyId, params.id);
      await sendDownload(response, {
        name: pdf.name,
        type: "application/pdf",
        data: pdf.data,
      });
    },
  }),
  route({
    method: "get",
    path: "/jobs/:id/photos",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      readJobPhotos(context, user.companyId, params.id),
  }),
  route({
    method: "get",
    path: "/jobs/:id/photos.zip",
    access: office,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      await requireJob(context.db, user.companyId, params.id);
      const zip = await zipJobPhotos(context, user.companyId, params.id);
      await sendDownload(response, {
        name: zip.name,
        type: "application/zip",
        attachment: true,
        data: zip.data,
      });
    },
  }),
  route({
    method: "post",
    path: "/jobs/:id/photos",
    access: office,
    params: idParams,
    query: z.object({
      stage: z.enum(photoStage.enumValues, "Choose where the photo goes."),
      caption: optionalText(120).default(null),
    }),
    upload: PHOTO,
    status: 201,
    handler: ({ context, user, params, query, file }) =>
      addOfficePhoto(context, user, params.id, query, file),
  }),
];
