import Link from "next/link";
import { Avatar, Button, Icon } from "@/components/ui";
import { routes } from "@/lib/routes";

/**
 * Office top bar: search, New job, notifications, signed-in user.
 * To wire: the search (jobs, customers, manifests; "/" focuses it) and the
 * notification count. The bell opens the dashboard list "Needs you today".
 */
export function TopBar() {
  return (
    <header className="topbar">
      <label className="search">
        <Icon name="search" />
        <input
          aria-label="Search"
          placeholder="Search jobs, customers, manifests"
        />
        <span className="kbd">/</span>
      </label>
      <div className="row topbar__actions">
        <Button href={routes.office.newJob}>
          <Icon name="plus" /> New job
        </Button>
        <Link
          className="icon-button"
          href={routes.office.dashboard}
          aria-label="Notifications"
        >
          <Icon name="bell" />
          <span className="icon-button__count">4</span>
        </Link>
        <Avatar tone="dark">MC</Avatar>
      </div>
    </header>
  );
}
