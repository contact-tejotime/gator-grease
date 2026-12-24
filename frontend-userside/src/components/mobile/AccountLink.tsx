import Link from "next/link";
import { Avatar } from "@/components/ui";
import { routes } from "@/lib/routes";
import type { CurrentUser } from "@/lib/user";

/** The initials in the corner: opens the account with log out. */
export function AccountLink({ user }: { user: CurrentUser }) {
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
