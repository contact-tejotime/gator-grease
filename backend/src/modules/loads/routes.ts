import { z } from "zod";
import { sendDownload } from "../../http/download.ts";
import { access, route } from "../../http/route.ts";
import { PHOTO, type UploadRule } from "../../http/upload.ts";
import {
  calendarDate,
  gallons,
  hasChanges,
  idParams,
  optionalEmail,
  optionalText,
  requiredText,
} from "../../http/validation.ts";
import { badRequest } from "../../lib/errors.ts";
import {
  ensureFloridaRule,
  listRules,
  readFacility,
  saveFacility,
  updateRule,
} from "./facility.ts";
import {
  closeLoad,
  openLoad,
  readCurrentLoad,
  readLoad,
  readLoads,
  readTechLoad,
  saveDisposal,
  saveLoadSignature,
  saveTicketPhoto,
} from "./loads.ts";
import {
  listManifests,
  readManifest,
  readManifestPdf,
  refreshDueDates,
  sendManifest,
} from "./manifests.ts";

const office = access.roles("owner", "office");
const owner = access.roles("owner");
const technician = access.roles("technician");

/** A drawn signature: the PNG of the signature pad. */
const SIGNATURE: UploadRule = { types: ["image/png"], maxMegabytes: 1 };

const disposalFields = {
  disposedOn: calendarDate,
  gallonsReceived: gallons,
  ticketNumber: requiredText("Type the ticket number.", 60),
  operatorName: requiredText("Type the facility operator's name.", 120),
  note: optionalText(1000).default(null),
};

const facilityFields = z.strictObject({
  name: requiredText("Type the facility's name.", 200),
  address: optionalText(),
  city: optionalText(100),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use the two letter state code, like FL."),
  zip: optionalText(10),
  county: optionalText(100),
  phone: optionalText(30),
  contactName: optionalText(120),
  contactEmail: optionalEmail,
  permitNumber: optionalText(60),
  certified: z.boolean(),
});

const ruleFields = z.strictObject({
  form: requiredText("Type the name of the state's form.", 200),
  days: z
    .int("Enter whole days.")
    .min(1, "Enter 1 or more.")
    .max(365, "Use at most 365 days."),
  countedFrom: z.enum(["disposal", "removal"], "Choose when the days start."),
  yearsKept: z
    .int("Enter whole years.")
    .min(1, "Enter 1 or more.")
    .max(30, "Use at most 30 years."),
});

export const loadRoutes = [
  /* ---------- Loads, for the office ---------- */
  route({
    method: "get",
    path: "/loads",
    access: office,
    handler: ({ context, user }) => readLoads(context, user),
  }),
  route({
    method: "post",
    path: "/loads",
    access: office,
    status: 201,
    body: z.strictObject({
      truckId: z.uuid("Choose a truck."),
      gallons: gallons.default(0),
      note: optionalText(200).default(null),
    }),
    handler: ({ context, user, body }) => openLoad(context, user, body),
  }),
  route({
    method: "get",
    path: "/loads/:id",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) => readLoad(context, user, params.id),
  }),
  route({
    method: "put",
    path: "/loads/:id/disposal",
    access: office,
    params: idParams,
    body: z.strictObject({
      ...disposalFields,
      takenById: z.uuid("Choose who took the load."),
    }),
    handler: ({ context, user, params, body }) =>
      saveDisposal(context, user, params.id, body, "office"),
  }),
  route({
    method: "put",
    path: "/loads/:id/ticket-photo",
    access: office,
    params: idParams,
    upload: PHOTO,
    handler: ({ context, user, params, file }) =>
      saveTicketPhoto(context, user, params.id, file, "office"),
  }),
  route({
    method: "post",
    path: "/loads/:id/close",
    access: office,
    params: idParams,
    body: z.strictObject({ note: optionalText(1000).default(null) }),
    handler: ({ context, user, params, body }) =>
      closeLoad(context, user, params.id, body),
  }),

  /* ---------- The disposal run, on the technician's phone ---------- */
  route({
    method: "get",
    path: "/tech/loads/current",
    access: technician,
    handler: ({ context, user }) => readCurrentLoad(context, user),
  }),
  route({
    method: "get",
    path: "/tech/loads/:id",
    access: technician,
    params: idParams,
    handler: ({ context, user, params }) =>
      readTechLoad(context, user, params.id),
  }),
  route({
    method: "put",
    path: "/tech/loads/:id/disposal",
    access: technician,
    params: idParams,
    body: z.strictObject(disposalFields),
    handler: ({ context, user, params, body }) =>
      saveDisposal(context, user, params.id, body, "technician"),
  }),
  route({
    method: "put",
    path: "/tech/loads/:id/ticket-photo",
    access: technician,
    params: idParams,
    upload: PHOTO,
    handler: ({ context, user, params, file }) =>
      saveTicketPhoto(context, user, params.id, file, "technician"),
  }),
  route({
    method: "put",
    path: "/tech/loads/:id/signatures/:role",
    access: technician,
    params: z.object({ id: z.uuid(), role: z.enum(["hauler", "operator"]) }),
    query: z.object({ name: requiredText("Type the name of who signs.", 120) }),
    upload: SIGNATURE,
    handler: ({ context, user, params, query, file }) =>
      saveLoadSignature(
        context,
        user,
        params.id,
        params.role,
        query.name,
        file,
      ),
  }),

  /* ---------- Manifests ---------- */
  route({
    method: "get",
    path: "/manifests",
    access: office,
    query: z.object({
      view: z.enum(["to_send", "sent", "all"]).default("to_send"),
      loadId: z.uuid().optional(),
    }),
    handler: ({ context, user, query }) => listManifests(context, user, query),
  }),
  route({
    method: "get",
    path: "/manifests/:id",
    access: office,
    params: idParams,
    handler: ({ context, user, params }) =>
      readManifest(context, user, params.id),
  }),
  route({
    method: "get",
    path: "/manifests/:id/pdf",
    access: office,
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      const pdf = await readManifestPdf(context, user, params.id);
      await sendDownload(response, {
        name: pdf.name,
        type: "application/pdf",
        data: pdf.data,
      });
    },
  }),
  route({
    method: "post",
    path: "/manifests/:id/send",
    access: office,
    params: idParams,
    body: z.strictObject({
      how: z.enum(["email", "hand"]).default("email"),
    }),
    handler: ({ context, user, params, body }) =>
      sendManifest(context, user, params.id, body),
  }),

  /* ---------- Settings ---------- */
  route({
    method: "get",
    path: "/disposal-facility",
    access: office,
    handler: async ({ context, user }) => ({
      facility: await readFacility(context.db, user.companyId),
    }),
  }),
  route({
    method: "patch",
    path: "/disposal-facility",
    access: owner,
    body: facilityFields.partial(),
    handler: async ({ context, user, body }) => {
      if (!hasChanges(body)) throw badRequest("Change something first.");
      const before = await readFacility(context.db, user.companyId);
      if (!before && !body.name) {
        throw badRequest("Check the marked fields.", {
          name: "Type the facility's name.",
        });
      }
      return saveFacility(context, user, body);
    },
  }),
  route({
    method: "get",
    path: "/manifest-rules",
    access: office,
    handler: async ({ context, user }) => {
      await ensureFloridaRule(context.db, user.companyId);
      return { rules: await listRules(context.db, user.companyId) };
    },
  }),
  route({
    method: "patch",
    path: "/manifest-rules/:id",
    access: owner,
    params: idParams,
    body: ruleFields.partial(),
    handler: async ({ context, user, params, body }) => {
      if (!hasChanges(body)) throw badRequest("Change something first.");
      const result = await updateRule(context, user, params.id, body);
      await refreshDueDates(context.db, user.companyId);
      return result;
    },
  }),
];
