export const ROLES = ["admin", "technician", "customer"] as const;
export type Role = (typeof ROLES)[number];

/** Roles an admin can give to staff. Customers get a login from their page. */
export const STAFF_ROLES = ["admin", "technician"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** The two web sites. */
export const SITES = ["admin", "user"] as const;
export type Site = (typeof SITES)[number];

/**
 * What each role counts as on each site. An admin does everything, so on the
 * other site they are a technician, with the jobs that are given to them.
 */
const SITE_ROLES: Record<Site, Partial<Record<Role, Role>>> = {
  admin: { admin: "admin" },
  user: { admin: "technician", technician: "technician", customer: "customer" },
};

/** The roles a person can use on this site. */
export function rolesOnSite(roles: readonly Role[], site: Site): Role[] {
  return sortRoles(roles.flatMap((role) => SITE_ROLES[site][role] ?? []));
}

/** Where to send someone who used the wrong site, or who gets an invite. */
export function homeSite(roles: readonly Role[]): Site {
  return rolesOnSite(roles, "admin").length > 0 ? "admin" : "user";
}

/** Each role once, in the same order everywhere. */
export function sortRoles<R extends Role>(roles: readonly R[]): R[] {
  return [...new Set(roles)].sort(
    (a, b) => ROLES.indexOf(a) - ROLES.indexOf(b),
  );
}
