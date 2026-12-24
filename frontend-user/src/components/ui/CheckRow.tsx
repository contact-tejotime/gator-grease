import Link from "next/link";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

type CheckRowProps = {
  /** Filled mark. Defaults to true. */
  checked?: boolean;
  /** Round mark: one choice out of several. */
  radio?: boolean;
  /** Green border: the chosen option in a list of choices. */
  selected?: boolean;
  /** Thick border: the step the technician is on now. */
  current?: boolean;
  /** Navigates when set. */
  href?: string;
  /** Renders a button. Use it with onClick for a step or a toggle. */
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
} & Pick<ComponentProps<"button">, "onClick">;

/**
 * A row with a check mark: checklist item, radio choice, or tappable step.
 * Without href or interactive it only shows state.
 */
export function CheckRow({
  checked = true,
  radio = false,
  selected = false,
  current = false,
  href,
  interactive = false,
  className,
  style,
  onClick,
  children,
}: CheckRowProps) {
  const classes = cx(
    "check-row",
    radio && "check-row--radio",
    !checked && "is-unchecked",
    selected && "is-selected",
    current && "is-current",
    className,
  );
  const content = (
    <>
      <span className="check-row__mark" aria-hidden="true" />
      {children}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes} style={style}>
        {content}
      </Link>
    );
  }

  if (interactive || onClick) {
    return (
      <button
        type="button"
        className={classes}
        style={style}
        onClick={onClick}
        aria-pressed={checked}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={classes} style={style}>
      {content}
    </div>
  );
}
