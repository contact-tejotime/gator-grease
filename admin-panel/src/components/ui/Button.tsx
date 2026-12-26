import Link from "next/link";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

type ButtonProps = {
  /** Navigates when set. Leave it out for an action and pass onClick. */
  href?: string;
  /** primary: the one main action. secondary: other actions. quiet: text only. */
  variant?: "primary" | "secondary" | "quiet";
  /** Full width and taller: the main action at the bottom of a phone screen. */
  block?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
} & Pick<
  ComponentProps<"button">,
  "onClick" | "disabled" | "type" | "form" | "aria-label"
>;

export function Button({
  href,
  variant = "primary",
  block = false,
  className,
  style,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = cx(
    "btn",
    variant !== "primary" && `btn--${variant}`,
    block && "btn--block",
    className,
  );

  if (href) {
    return (
      <Link
        href={href}
        className={classes}
        style={style}
        aria-label={rest["aria-label"]}
      >
        {children}
      </Link>
    );
  }

  return (
    <button type={type} className={classes} style={style} {...rest}>
      {children}
    </button>
  );
}

type TextButtonProps = {
  children: ReactNode;
  /** Red, for something that cannot be undone. */
  danger?: boolean;
} & Pick<ComponentProps<"button">, "onClick" | "disabled" | "aria-label">;

/** Looks like a text link, but triggers an action instead of navigating. */
export function TextButton({ children, danger, ...rest }: TextButtonProps) {
  return (
    <button
      type="button"
      className={danger ? "link-button link-button--danger" : "link-button"}
      {...rest}
    >
      {children}
    </button>
  );
}
