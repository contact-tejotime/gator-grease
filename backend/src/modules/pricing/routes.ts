import { z } from "zod";
import { jobCategory } from "../../db/schema/index.ts";
import { access, route } from "../../http/route.ts";
import {
  cents,
  gallons,
  hasChanges,
  idParams,
  optionalText,
  requiredText,
} from "../../http/validation.ts";
import {
  createPrice,
  estimateVisit,
  listPrices,
  listTemplates,
  removePrice,
  saveTemplate,
  updatePrice,
} from "./service.ts";

const office = access.roles("owner", "office");
const owner = access.roles("owner");
const category = z.enum(jobCategory.enumValues);

const priceFields = z.strictObject({
  code: requiredText("Enter a short code.", 20),
  description: requiredText("Enter what the customer reads."),
  unitPriceCents: cents,
  capacityFrom: gallons.nullable(),
  capacityTo: gallons.nullable(),
  appliesTo: z.array(category).max(3),
});

const templateFields = z.strictObject({
  name: requiredText("Enter a name.", 120),
  description: requiredText("Enter what the customer reads."),
  instructions: optionalText(4000),
  category,
  addsCleaningPrice: z.boolean(),
  createsManifest: z.boolean(),
  durationMinutes: z.int().min(15, "Use at least 15 minutes.").max(1440),
  /** The service report the technician fills in. */
  formId: z.uuid("Choose a form.").nullable().optional(),
  lines: z
    .array(
      z.strictObject({
        priceItemId: z.uuid(),
        quantity: z.int().min(1).max(999),
      }),
    )
    .max(30),
});

export const pricingRoutes = [
  route({
    method: "get",
    path: "/price-list",
    access: office,
    handler: async ({ context, user }) => ({
      items: await listPrices(context.db, user.companyId),
    }),
  }),
  route({
    method: "post",
    path: "/price-list",
    access: owner,
    body: priceFields.partial({
      capacityFrom: true,
      capacityTo: true,
      appliesTo: true,
    }),
    status: 201,
    handler: ({ context, user, body }) =>
      createPrice(context, user, {
        ...body,
        capacityFrom: body.capacityFrom ?? null,
        capacityTo: body.capacityTo ?? null,
        appliesTo: body.appliesTo ?? [],
      }),
  }),
  route({
    method: "patch",
    path: "/price-list/:id",
    access: owner,
    params: idParams,
    body: priceFields.partial().refine(hasChanges, "Nothing to change."),
    handler: ({ context, user, params, body }) =>
      updatePrice(context, user, params.id, body),
  }),
  route({
    method: "delete",
    path: "/price-list/:id",
    access: owner,
    params: idParams,
    handler: ({ context, user, params }) =>
      removePrice(context, user, params.id),
  }),
  route({
    method: "get",
    path: "/job-templates",
    access: office,
    handler: async ({ context, user }) => ({
      templates: await listTemplates(context.db, user.companyId),
    }),
  }),
  route({
    method: "post",
    path: "/job-templates",
    access: owner,
    body: templateFields,
    status: 201,
    handler: ({ context, user, body }) =>
      saveTemplate(context, user, null, body),
  }),
  route({
    method: "patch",
    path: "/job-templates/:id",
    access: owner,
    params: idParams,
    body: templateFields
      .partial()
      .extend({ archived: z.boolean().optional() })
      .refine(hasChanges, "Nothing to change."),
    handler: ({ context, user, params, body }) =>
      saveTemplate(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/pricing/estimate",
    access: office,
    body: z.strictObject({
      locationId: z.uuid("Choose a location."),
      templateId: z.uuid("Choose a job template."),
      category: category.default("standard"),
    }),
    handler: ({ context, user, body }) =>
      estimateVisit(context, user.companyId, body),
  }),
];
