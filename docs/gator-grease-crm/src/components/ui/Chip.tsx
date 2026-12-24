import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type ChipProps = {
  /** Navigates when set. Without it the chip is a filter to wire up. */
  href?: string;
  children: ReactNode;
} & Pick<ComponentProps<"button">, "onClick">;

/** Filter shown above a list, for example "County: any". */
export function Chip({ href, onClick, children }: ChipProps) {
  if (href) {
    return (
      <Link href={href} className="chip">
        {children}
      </Link>
    );
  }

  return (
    <button type="button" className="chip" onClick={onClick}>
      {children}
    </button>
  );
}
