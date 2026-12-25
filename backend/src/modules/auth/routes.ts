import { z } from "zod";
import type { Response } from "express";
import type { AppContext } from "../../context.ts";
import { access, route } from "../../http/route.ts";
import {
  clearSessionCookie,
  setSessionCookie,
} from "../../http/session-cookie.ts";
import { emailAddress, newPassword } from "../../http/validation.ts";
import { badRequest, forbidden } from "../../lib/errors.ts";
import { rolesOnSite, type Site } from "../../lib/roles.ts";
import { findLink, usePasswordLink, type Purpose } from "./password-links.ts";
import {
  changePassword,
  describeCurrentUser,
  logIn,
  requestPasswordReset,
} from "./service.ts";
import { createSession, endSession } from "./sessions.ts";

const everyone = access.roles("owner", "office", "technician", "customer");

/** A password somebody types to log in: any length, but not endless. */
const typedPassword = z.string().min(1, "Enter your password.").max(200);
const linkToken = z.string().min(20).max(100);

function requireSite(site: Site | null): Site {
  if (!site) {
    throw badRequest("The x-gg-site header must be admin or user.");
  }
  return site;
}

/** Saves the password, then logs the person in when they are on their site. */
async function finishPasswordLink(
  context: AppContext,
  response: Response,
  site: Site | null,
  input: { token: string; password: string; purpose: Purpose },
) {
  const { user, roles } = await usePasswordLink(context, input);
  if (!site || rolesOnSite(roles, site).length === 0) {
    return { loggedIn: false };
  }
  const token = await createSession(context, context.db, user, site);
  setSessionCookie(response, context.config, site, token);
  return { loggedIn: true };
}

export const authRoutes = [
  route({
    method: "post",
    path: "/auth/login",
    access: access.public,
    limits: [
      { by: "address and email", minutes: 15, max: 10, onlyFailures: true },
      { by: "email", minutes: 15, max: 50, onlyFailures: true },
      { by: "address", minutes: 15, max: 100, onlyFailures: true },
    ],
    body: z.strictObject({ email: emailAddress, password: typedPassword }),
    handler: async ({ context, site, body, response }) => {
      const from = requireSite(site);
      const token = await logIn(context, from, body);
      setSessionCookie(response, context.config, from, token);
    },
  }),

  route({
    method: "post",
    path: "/auth/forgot-password",
    access: access.public,
    limits: [
      { by: "email", minutes: 60, max: 5 },
      { by: "address", minutes: 60, max: 30 },
    ],
    body: z.strictObject({ email: emailAddress }),
    handler: async ({ context, site, body }) => {
      await requestPasswordReset(context, site, body.email);
    },
  }),

  route({
    method: "post",
    path: "/auth/check-link",
    access: access.public,
    limits: [{ by: "address", minutes: 15, max: 60 }],
    body: z.strictObject({
      token: linkToken,
      purpose: z.enum(["invite", "reset"]),
    }),
    handler: ({ context, body }) => findLink(context, body.token, body.purpose),
  }),

  route({
    method: "post",
    path: "/auth/accept-invite",
    access: access.public,
    limits: [{ by: "address", minutes: 15, max: 30 }],
    body: z.strictObject({ token: linkToken, password: newPassword }),
    handler: ({ context, site, body, response }) =>
      finishPasswordLink(context, response, site, {
        ...body,
        purpose: "invite",
      }),
  }),

  route({
    method: "post",
    path: "/auth/reset-password",
    access: access.public,
    limits: [{ by: "address", minutes: 15, max: 30 }],
    body: z.strictObject({ token: linkToken, password: newPassword }),
    handler: ({ context, site, body, response }) =>
      finishPasswordLink(context, response, site, {
        ...body,
        purpose: "reset",
      }),
  }),

  route({
    method: "get",
    path: "/auth/me",
    access: everyone,
    handler: ({ context, user }) => describeCurrentUser(context, user),
  }),

  route({
    method: "post",
    path: "/auth/logout",
    access: everyone,
    handler: async ({ context, user, response }) => {
      await endSession(context, user.sessionId);
      clearSessionCookie(response, context.config, user.site);
    },
  }),

  route({
    method: "post",
    path: "/auth/change-password",
    access: everyone,
    limits: [{ by: "address", minutes: 15, max: 20, onlyFailures: true }],
    body: z.strictObject({ currentPassword: typedPassword, newPassword }),
    handler: async ({ context, user, body }) => {
      if (user.readOnly) {
        throw forbidden(
          "You are looking at a customer's portal. Change your own password on the office site.",
        );
      }
      await changePassword(context, user, body);
    },
  }),
];
