import type { IconName } from "@/components/ui";
import { routes } from "@/lib/routes";

export type NavItem = {
  label: string;
  href: string;
  icon: IconName;
  /** Which of the API's counts shows at the end of the row: things waiting there. */
  count?: keyof NavCounts;
  /** Only active on the exact path, not on pages below it. */
  exact?: boolean;
  /** Other path prefixes that keep this item active. */
  alsoActiveFor?: string[];
};

/** From the API: new portal requests, jobs to book, manifests to send. */
export type NavCounts = { jobs: number; dispatch: number; loads: number };

export type NavGroup = {
  label: string;
  items: NavItem[];
};

/** Office sidebar. An area gets its link in the module that builds it. */
export const officeNav: NavGroup[] = [
  {
    label: "Work",
    items: [
      { label: "Dashboard", href: routes.home, icon: "home", exact: true },
      { label: "Jobs", href: routes.jobs, icon: "jobs", count: "jobs" },
      {
        label: "Dispatch",
        href: routes.dispatch,
        icon: "calendar",
        count: "dispatch",
      },
      { label: "Contracts", href: routes.contracts, icon: "repeat" },
    ],
  },
  {
    label: "Customers",
    items: [
      {
        label: "Customers",
        href: routes.customers,
        icon: "customers",
        alsoActiveFor: ["/locations"],
      },
    ],
  },
  {
    label: "Marketing",
    items: [{ label: "MailCRM", href: routes.mailcrm, icon: "mail" }],
  },
  {
    label: "Compliance",
    items: [
      {
        label: "Truck loads",
        href: routes.loads,
        icon: "truck",
        alsoActiveFor: ["/manifests"],
        count: "loads",
      },
      { label: "Forms", href: routes.forms, icon: "form" },
    ],
  },
  {
    label: "Money",
    items: [
      { label: "Invoices", href: routes.invoices, icon: "invoice" },
      { label: "Reports", href: routes.reports, icon: "chart" },
    ],
  },
  {
    label: "Admin",
    items: [{ label: "Settings", href: routes.settings, icon: "settings" }],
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
