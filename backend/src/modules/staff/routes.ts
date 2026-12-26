import { z } from "zod";
import { access, route } from "../../http/route.ts";
import {
  emailAddress,
  idParams,
  optionalMobileNumber,
  personName,
} from "../../http/validation.ts";
import { STAFF_ROLES } from "../../lib/roles.ts";
import {
  createStaffResetLink,
  deleteStaff,
  inviteStaff,
  listStaff,
  resendInvite,
  restoreStaff,
  revokeStaff,
  updateStaff,
} from "./service.ts";

const admin = access.roles("admin");

/** Everyone on the staff has one role. An admin does everything. */
const staffRoles = z
  .array(z.enum(STAFF_ROLES), "Choose a role.")
  .length(1, "Choose a role.");

const newStaff = z.strictObject({
  name: personName,
  email: emailAddress,
  mobile: optionalMobileNumber.default(null),
  roles: staffRoles,
});

const staffChanges = z
  .strictObject({
    name: personName.optional(),
    email: emailAddress.optional(),
    mobile: optionalMobileNumber.optional(),
    roles: staffRoles.optional(),
  })
  .refine((changes) => Object.keys(changes).length > 0, "Nothing to change.");

export const staffRoutes = [
  route({
    method: "get",
    path: "/staff",
    access: admin,
    handler: async ({ context, user }) => ({
      staff: await listStaff(context, user.companyId),
    }),
  }),

  route({
    method: "post",
    path: "/staff",
    access: admin,
    body: newStaff,
    status: 201,
    handler: ({ context, user, body }) => inviteStaff(context, user, body),
  }),

  route({
    method: "patch",
    path: "/staff/:id",
    access: admin,
    params: idParams,
    body: staffChanges,
    handler: ({ context, user, params, body }) =>
      updateStaff(context, user, params.id, body),
  }),

  route({
    method: "post",
    path: "/staff/:id/resend-invite",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      resendInvite(context, user, params.id),
  }),

  route({
    method: "post",
    path: "/staff/:id/reset-link",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      createStaffResetLink(context, user, params.id),
  }),

  route({
    method: "post",
    path: "/staff/:id/revoke",
    access: admin,
    params: idParams,
    handler: async ({ context, user, params }) => ({
      member: await revokeStaff(context, user, params.id),
    }),
  }),

  route({
    method: "post",
    path: "/staff/:id/restore",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      restoreStaff(context, user, params.id),
  }),

  route({
    method: "delete",
    path: "/staff/:id",
    access: admin,
    params: idParams,
    handler: ({ context, user, params }) =>
      deleteStaff(context, user, params.id),
  }),
];
