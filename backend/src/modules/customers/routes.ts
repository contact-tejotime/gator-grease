import { z } from "zod";
import { frequency } from "../../db/schema/index.ts";
import { access, route } from "../../http/route.ts";
import { PHOTO } from "../../http/upload.ts";
import {
  emailAddress,
  hasChanges,
  idParams,
  optionalEmail,
  optionalMobileNumber,
  optionalText,
  pageNumber,
  personName,
  requiredText,
} from "../../http/validation.ts";
import {
  createAuthority,
  listAuthorities,
  updateAuthority,
} from "./authorities.ts";
import { importCustomers } from "./import.ts";
import {
  CUSTOMER_SORTS,
  CUSTOMER_VIEWS,
  listCustomerChoices,
  listCustomers,
} from "./list.ts";
import {
  invitePortalUser,
  listPortalUsers,
  restorePortalUser,
  revokePortalUser,
} from "./portal-users.ts";
import {
  createCustomer,
  createLocation,
  createTrap,
  readCustomer,
  readLocation,
  removeTrap,
  saveTrapPhoto,
  updateCustomer,
  updateLocation,
  updateTrap,
} from "./service.ts";

const admin = access.roles("admin");
const nothingToChange = "Nothing to change.";

const state = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "Use two letters, like FL.");
const zip = z
  .string()
  .trim()
  .regex(/^(\d{5}(-\d{4})?)?$/, "Enter a zip code like 34102.")
  .nullable()
  .transform((value) => value || null);

const customerFields = z.strictObject({
  name: requiredText("Enter the name of the customer.", 160),
  billingName: optionalText(),
  billingPhone: optionalMobileNumber,
  billingAddress: optionalText(),
  billingCity: optionalText(),
  billingState: optionalText(2),
  billingZip: zip,
  documentsEmail: optionalEmail,
  termsDays: z
    .int()
    .min(0, "Use 0 to 120 days.")
    .max(120, "Use 0 to 120 days.")
    .nullable(),
  invoiceMode: z.enum(["per_visit", "combined"]),
  notes: optionalText(4000),
});

const locationFields = z.strictObject({
  name: requiredText("Enter the name of the location.", 160),
  address: requiredText("Enter the street and number."),
  city: requiredText("Enter the city."),
  state,
  zip,
  county: requiredText("Enter the county.").transform((value) =>
    value.replace(/\s+county$/i, ""),
  ),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  contactName: optionalText(),
  contactRole: optionalText(),
  contactPhone: optionalMobileNumber,
  contactEmail: optionalEmail,
  managerName: optionalText(),
  managerPhone: optionalMobileNumber,
  accessNotes: optionalText(4000),
  businessHours: optionalText(),
  documentsCopyEmail: optionalEmail,
});

const trapFields = z.strictObject({
  kind: z.enum(["inside_trap", "outside_interceptor"], "Choose the kind."),
  capacityGallons: z
    .int("Enter the size in gallons.")
    .min(1, "Enter the size in gallons.")
    .max(20_000, "This is too many gallons."),
  capacityEstimated: z.boolean(),
  position: optionalText(),
});

/** Everything but the listed fields may be left out of a new record. */
const newCustomer = customerFields.partial().required({ name: true });
const newTrap = trapFields.partial({ capacityEstimated: true, position: true });
const newLocation = locationFields
  .partial()
  .required({ name: true, address: true, city: true, county: true })
  .extend({ traps: z.array(newTrap).max(8).default([]) });

const authorityFields = z.strictObject({
  kind: z.enum(["county", "city"]),
  name: requiredText("Enter the name."),
  state,
  manifestEmail: optionalEmail,
});

const customerUserParams = z.object({ id: z.uuid(), userId: z.uuid() });

export const customerRoutes = [
  route({
    method: "get",
    path: "/customers",
    access: admin,
    query: z.object({
      view: z.enum(CUSTOMER_VIEWS).default("all"),
      county: optionalText().default(null),
      frequency: z.enum(frequency.enumValues).nullable().default(null),
      q: optionalText().default(null),
      sort: z.enum(CUSTOMER_SORTS).default("name"),
      page: pageNumber,
    }),
    handler: ({ context, user, query }) =>
      listCustomers(context, user.companyId, query),
  }),
  route({
    method: "post",
    path: "/customers",
    access: admin,
    body: newCustomer.extend({ location: newLocation.optional() }),
    status: 201,
    handler: ({ context, user, body }) => createCustomer(context, user, body),
  }),
  route({
    method: "post",
    path: "/customers/import",
    access: admin,
    body: z.strictObject({
      csv: z.string().min(1, "Choose a CSV file."),
      dryRun: z.boolean(),
    }),
    handler: ({ context, user, body }) => importCustomers(context, user, body),
  }),
  // Before "/customers/:id", which would take "choices" for an id.
  route({
    method: "get",
    path: "/customers/choices",
    access: admin,
    handler: ({ context, user }) =>
      listCustomerChoices(context, user.companyId),
  }),
  route({
    method: "get",
    path: "/customers/:id",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      readCustomer(context, user.companyId, params.id),
  }),
  route({
    method: "patch",
    path: "/customers/:id",
    access: admin,
    params: idParams,
    body: customerFields
      .partial()
      .extend({ archived: z.boolean().optional() })
      .refine(hasChanges, nothingToChange),
    handler: ({ context, user, params, body }) =>
      updateCustomer(context, user, params.id, body),
  }),

  route({
    method: "get",
    path: "/customers/:id/portal-users",
    access: admin,
    params: idParams,
    handler: async ({ context, user, params }) => ({
      users: await listPortalUsers(context.db, user.companyId, params.id),
    }),
  }),
  route({
    method: "post",
    path: "/customers/:id/portal-users",
    access: admin,
    params: idParams,
    body: z.strictObject({
      name: personName,
      email: emailAddress,
      mobile: optionalMobileNumber.default(null),
    }),
    status: 201,
    handler: ({ context, user, params, body }) =>
      invitePortalUser(context, user, params.id, body),
  }),
  route({
    method: "post",
    path: "/customers/:id/portal-users/:userId/restore",
    access: admin,
    params: customerUserParams,
    handler: ({ context, user, params }) =>
      restorePortalUser(context, user, params.id, params.userId),
  }),
  route({
    method: "post",
    path: "/customers/:id/portal-users/:userId/revoke",
    access: admin,
    params: customerUserParams,
    handler: ({ context, user, params }) =>
      revokePortalUser(context, user, params.id, params.userId),
  }),

  route({
    method: "post",
    path: "/customers/:id/locations",
    access: admin,
    params: idParams,
    body: newLocation,
    status: 201,
    handler: ({ context, user, params, body }) =>
      createLocation(context, user, params.id, body),
  }),
  route({
    method: "get",
    path: "/locations/:id",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      readLocation(context, user.companyId, params.id),
  }),
  route({
    method: "patch",
    path: "/locations/:id",
    access: admin,
    params: idParams,
    body: locationFields
      .partial()
      .extend({ archived: z.boolean().optional() })
      .refine(hasChanges, nothingToChange),
    handler: ({ context, user, params, body }) =>
      updateLocation(context, user, params.id, body),
  }),

  route({
    method: "post",
    path: "/locations/:id/traps",
    access: admin,
    params: idParams,
    body: newTrap,
    status: 201,
    handler: ({ context, user, params, body }) =>
      createTrap(context, user, params.id, body),
  }),
  route({
    method: "patch",
    path: "/traps/:id",
    access: admin,
    params: idParams,
    body: trapFields.partial().refine(hasChanges, nothingToChange),
    handler: ({ context, user, params, body }) =>
      updateTrap(context, user, params.id, body),
  }),
  route({
    method: "delete",
    path: "/traps/:id",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      removeTrap(context, user, params.id),
  }),
  route({
    method: "put",
    path: "/traps/:id/photo",
    access: admin,
    params: idParams,
    upload: PHOTO,
    handler: ({ context, user, params, file }) =>
      saveTrapPhoto(context, user, params.id, file),
  }),

  route({
    method: "get",
    path: "/authorities",
    access: admin,
    handler: ({ context, user }) => listAuthorities(context, user.companyId),
  }),
  route({
    method: "post",
    path: "/authorities",
    access: admin,
    body: authorityFields.partial({ state: true, manifestEmail: true }),
    status: 201,
    handler: ({ context, user, body }) => createAuthority(context, user, body),
  }),
  route({
    method: "patch",
    path: "/authorities/:id",
    access: admin,
    params: idParams,
    body: authorityFields
      .omit({ kind: true })
      .partial()
      .refine(hasChanges, nothingToChange),
    handler: ({ context, user, params, body }) =>
      updateAuthority(context, user, params.id, body),
  }),
];
