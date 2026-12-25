import type { Role } from "./user";

/** What makes this app the technician and customer site. */
export const SITE = "user";

/** Set by the API on log in. The browser sends it back on every request. */
export const SESSION_COOKIE = `gg_${SITE}`;

/** Pages that open without a login, with everything below them. */
export const PUBLIC_PATHS = [
  "/login",
  "/forgot-password",
  "/reset-password",
  "/invite",
  // Private links: the secret in the address is the key.
  "/quote",
  "/track",
  "/times",
  "/pay",
  // Where the office's look at a customer's portal ends.
  "/view-as",
];

/** The first page after log in. */
export function homeFor(roles: readonly Role[]): string {
  return roles.includes("technician") ? "/tech" : "/portal";
}

export const SITE_TITLE = "Gator Grease";
export const SITE_DESCRIPTION =
  "For technicians and customers of Gator Grease.";
