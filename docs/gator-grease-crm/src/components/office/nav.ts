import type { IconName } from "@/components/ui";
import { routes } from "@/lib/routes";

export type NavItem = {
  label: string;
  href: string;
  icon: IconName;
  /** Number shown at the end of the row: things waiting in that area. */
  count?: number;
  /** Only active on the exact path, not on pages below it. */
  exact?: boolean;
  /** Other path prefixes that keep this item active. */
  alsoActiveFor?: string[];
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

/**
 * Office sidebar. The counts are sample numbers from the design: 3 jobs
 * waiting for a time, 5 manifests to send. Load them from the API.
 */
export const officeNav: NavGroup[] = [
  {
    label: "Work",
    items: [
      {
        label: "Dashboard",
        href: routes.office.dashboard,
        icon: "home",
        exact: true,
      },
      { label: "Jobs", href: routes.office.jobs, icon: "jobs" },
      {
        label: "Dispatch board",
        href: routes.office.dispatch,
        icon: "calendar",
        count: 3,
      },
    ],
  },
  {
    label: "Customers",
    items: [
      { label: "Customers", href: routes.office.customers, icon: "customers" },
      { label: "Contracts", href: routes.office.contracts, icon: "repeat" },
    ],
  },
  {
    label: "Compliance",
    items: [
      {
        label: "Truck loads",
        href: routes.office.loads,
        icon: "truck",
        count: 5,
        alsoActiveFor: ["/office/manifests"],
      },
      { label: "Forms", href: routes.office.forms, icon: "form" },
    ],
  },
  {
    label: "Money",
    items: [
      { label: "Invoices", href: routes.office.invoices, icon: "invoice" },
    ],
  },
  {
    label: "Admin",
    items: [
      { label: "Settings", href: routes.office.settings, icon: "settings" },
    ],
  },
];

export function isNavItemActive(
  item: NavItem,
  pathname: string | null,
): boolean {
  if (!pathname) return false;
  if (item.exact) return pathname === item.href;
  const prefixes = [item.href, ...(item.alsoActiveFor ?? [])];
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
