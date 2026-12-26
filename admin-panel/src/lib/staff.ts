import type { Role } from "./user";

export type StaffRole = Exclude<Role, "customer">;

/** One row of the staff list, as the API sends it. */
export type StaffMember = {
  id: string;
  name: string;
  initials: string;
  email: string;
  mobile: string | null;
  roles: StaffRole[];
  status: "invited" | "active" | "revoked";
  /** Only while the person has not accepted yet. */
  invite: { state: "sent" | "sending" | "not_sent"; expired: boolean } | null;
};

/** The choices of the "Role" list. A new person starts with the first. */
export const STAFF_ROLES: readonly StaffRole[] = ["technician", "admin"];

/** Who a job can be given to: technicians first, then admins. */
export const techniciansFirst = (staff: readonly StaffMember[]) => [
  ...staff.filter((person) => person.roles.includes("technician")),
  ...staff.filter((person) => !person.roles.includes("technician")),
];
