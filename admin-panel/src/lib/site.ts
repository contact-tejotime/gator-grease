import type { Role } from "./user";

/** What makes this app the office site. The other app has its own copy. */
export const SITE = "admin";

/** Set by the API on log in. The browser sends it back on every request. */
export const SESSION_COOKIE = `gg_${SITE}`;

/** Pages that open without a login, with everything below them. */
export const PUBLIC_PATHS = [
  "/login",
  "/forgot-password",
  "/reset-password",
  "/invite",
];

/** The first page after log in. */
export const homeFor: (roles: readonly Role[]) => string = () => "/settings";

export const SITE_TITLE = "Gator Grease CRM";
export const SITE_DESCRIPTION = "Office portal for owners and office staff.";
