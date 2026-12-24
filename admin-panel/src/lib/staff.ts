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

/** The choices of the "Portal" list. */
export const PORTAL_CHOICES: StaffRole[][] = [
  ["technician"],
  ["office"],
  ["office", "technician"],
  ["owner"],
  ["owner", "technician"],
];
