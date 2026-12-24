import Link from "next/link";
import { Suspense } from "react";
import { Avatar, Button, Icon } from "@/components/ui";
import { getCurrentUser } from "@/lib/api";
import { routes } from "@/lib/routes";
import { SearchBox } from "./SearchBox";

/** Office top bar: search, New job and the signed-in person. */
export function TopBar() {
  return (
    <header className="topbar">
      <Suspense fallback={<div className="search" />}>
        <SearchBox />
      </Suspense>
      <div className="row topbar__actions">
        <Button href={routes.newJob} aria-label="New job">
          <Icon name="plus" /> <span className="wide-only">New job</span>
        </Button>
        <Suspense fallback={<Avatar tone="dark">&nbsp;</Avatar>}>
          <AccountLink />
        </Suspense>
      </div>
    </header>
  );
}

async function AccountLink() {
  const user = await getCurrentUser();
  return (
    <Link
      href={routes.account}
      className="avatar-link"
      aria-label={`Your account, ${user.name}`}
    >
      <Avatar tone="dark">{user.initials}</Avatar>
    </Link>
  );
}
