import Link from "next/link";
import { Fragment } from "react";
import { Icon } from "@/components/ui";
import { cx } from "@/lib/cx";
import { isNavItemActive, officeNav } from "./nav";

type SidebarNavListProps = {
  /** Current path, or null while it is not known yet. */
  pathname: string | null;
};

/** The grouped links of the office sidebar. */
export function SidebarNavList({ pathname }: SidebarNavListProps) {
  return (
    <>
      {officeNav.map((group) => (
        <Fragment key={group.label}>
          <div className="sidebar__label">{group.label}</div>
          {group.items.map((item) => {
            const active = isNavItemActive(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cx("sidebar__link", active && "is-active")}
                aria-current={active ? "page" : undefined}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.count ? (
                  <span className="sidebar__count">{item.count}</span>
                ) : null}
              </Link>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}
