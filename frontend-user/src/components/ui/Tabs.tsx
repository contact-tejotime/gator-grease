import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/cx";

type TabsProps = {
  /** Names the group for screen readers, for example "Job views". */
  label: string;
  children: ReactNode;
};

export function Tabs({ label, children }: TabsProps) {
  return (
    <nav className="tabs" aria-label={label}>
      {children}
    </nav>
  );
}

type TabProps = {
  /** Navigates when set. Without it the tab is a filter to wire up. */
  href?: string;
  active?: boolean;
  /** Number or short text shown in a bubble after the label. */
  count?: ReactNode;
  children: ReactNode;
} & Pick<ComponentProps<"button">, "onClick">;

export function Tab({
  href,
  active = false,
  count,
  onClick,
  children,
}: TabProps) {
  const classes = cx("tab", active && "is-active");
  const content = (
    <>
      {children}
      {count !== undefined && <span className="tab__count">{count}</span>}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className={classes}
        aria-current={active ? "page" : undefined}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={classes}
      aria-pressed={active}
      onClick={onClick}
    >
      {content}
    </button>
  );
}
