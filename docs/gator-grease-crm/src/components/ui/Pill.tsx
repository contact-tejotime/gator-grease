import type { ReactNode } from "react";

/**
 * Status colors used across the product.
 * green: done or healthy. blue: happening now. amber: needs attention or held.
 * red: overdue or failed. neutral: not started, or not a customer visit.
 */
export type Tone = "green" | "amber" | "blue" | "neutral" | "red";

type PillProps = {
  tone?: Tone;
  children: ReactNode;
};

/** Small status label with a dot. */
export function Pill({ tone = "neutral", children }: PillProps) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}
