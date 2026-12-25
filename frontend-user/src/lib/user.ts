export type Role = "owner" | "office" | "technician" | "customer";

/** The signed-in person, as the API describes them. */
export type CurrentUser = {
  id: string;
  name: string;
  initials: string;
  email: string;
  mobile: string | null;
  /** The roles that count on this site. */
  roles: Role[];
  company: { name: string; phone: string | null; timeZone: string };
  /** The customer of a portal login, or the one the office looks at. */
  customer: { id: string; name: string } | null;
  /** Office staff looking at a customer's portal: nothing can be changed. */
  readOnly: boolean;
};

/** "+12395550123" reads as "(239) 555-0123". Other countries stay as they are. */
export function phoneLabel(phone: string): string {
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(phone);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : phone;
}

/** "Ken Wu" is "KW". */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => word[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

const ROLE_NAMES: Record<Role, string> = {
  owner: "Owner",
  office: "Office",
  technician: "Technician",
  customer: "Customer",
};

/** "Office and technician" */
export function roleLabel(roles: readonly Role[]): string {
  return roles
    .map((role, index) =>
      index === 0 ? ROLE_NAMES[role] : ROLE_NAMES[role].toLowerCase(),
    )
    .join(" and ");
}
