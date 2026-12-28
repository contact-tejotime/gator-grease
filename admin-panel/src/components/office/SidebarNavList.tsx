import Link from "next/link";
import { Fragment } from "react";
import McNavBadge from "@/components/mailcrm/McNavBadge";
import { Icon } from "@/components/ui";
import { cx } from "@/lib/cx";
import { routes } from "@/lib/routes";
import { isNavItemActive, officeNav, type NavCounts } from "./nav";

type SidebarNavListProps = {
  /** Current path, or null while it is not known yet. */
  pathname: string | null;
  /** Things waiting in each area, once the API has answered. */
  counts?: NavCounts | null;
};

/** The grouped links of the office sidebar. */
export function SidebarNavList({ pathname, counts }: SidebarNavListProps) {
  return (
    <>
      {officeNav.map((group) => (
        <Fragment key={group.label}>
          <div className="sidebar__label">{group.label}</div>
          {group.items.map((item) => {
            const active = isNavItemActive(item, pathname);
            const count = item.count && counts ? counts[item.count] : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cx("sidebar__link", active && "is-active")}
                aria-current={active ? "page" : undefined}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {count > 0 && (
                  <span
                    className="sidebar__count"
                    aria-label={`${count} waiting`}
                  >
                    {count}
                  </span>
                )}
                {/* MailCRM counts its own unread replies and notifications. */}
                {item.href === routes.mailcrm && pathname && <McNavBadge />}
              </Link>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}
