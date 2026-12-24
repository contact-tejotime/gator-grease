import Link from "next/link";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

type SegmentedProps = {
  /** Names the group for screen readers, for example "Time range". */
  label: string;
  /** Full width with equal options, for phone screens. */
  block?: boolean;
  style?: CSSProperties;
  children: ReactNode;
};

/** A row of joined options where exactly one is active. */
export function Segmented({
  label,
  block = false,
  style,
  children,
}: SegmentedProps) {
  return (
    <div
      className={cx("segmented", block && "segmented--block")}
      role="group"
      aria-label={label}
      style={style}
    >
      {children}
    </div>
  );
}

type SegmentedOptionProps = {
  /** Navigates when set. Without it the option is a choice to wire up. */
  href?: string;
  active?: boolean;
  children: ReactNode;
} & Pick<ComponentProps<"button">, "onClick">;

export function SegmentedOption({
  href,
  active = false,
  onClick,
  children,
}: SegmentedOptionProps) {
  const classes = cx("segmented__option", active && "is-active");

  if (href) {
    return (
      <Link
        href={href}
        className={classes}
        aria-current={active ? "true" : undefined}
      >
        {children}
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
      {children}
    </button>
  );
}
