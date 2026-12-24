export const ROLES = ["owner", "office", "technician", "customer"] as const;
export type Role = (typeof ROLES)[number];

/** Roles the owner can give to staff. Customers get a login from their page. */
export const STAFF_ROLES = ["owner", "office", "technician"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** The two web sites. Each one only uses the roles that belong on it. */
export const SITES = ["admin", "userside"] as const;
export type Site = (typeof SITES)[number];

const SITE_ROLES: Record<Site, readonly Role[]> = {
  admin: ["owner", "office"],
  userside: ["technician", "customer"],
};

/** The roles a person can use on this site. */
export function rolesOnSite(roles: readonly Role[], site: Site): Role[] {
  return SITE_ROLES[site].filter((role) => roles.includes(role));
}

/** Where to send someone who used the wrong site, or who gets an invite. */
export function homeSite(roles: readonly Role[]): Site {
  return rolesOnSite(roles, "admin").length > 0 ? "admin" : "userside";
}

/** Same order everywhere, so "office and technician" never flips. */
export function sortRoles<R extends Role>(roles: readonly R[]): R[] {
  return [...new Set(roles)].sort(
    (a, b) => ROLES.indexOf(a) - ROLES.indexOf(b),
  );
}
