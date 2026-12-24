import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

type GridProps = {
  /**
   * Smallest column width in pixels. The grid fits as many equal columns as
   * the space allows and drops to one column on a phone.
   */
  min?: number;
  /** A fixed number of equal columns. Use instead of min. */
  columns?: number;
  /** Space between cells in pixels. Defaults to 16. */
  gap?: number;
  /** "start" stops cards in a row from stretching to the tallest one. */
  align?: "start";
  className?: string;
  children: ReactNode;
};

export function Grid({
  min,
  columns,
  gap,
  align,
  className,
  children,
}: GridProps) {
  const style: CSSProperties = { gap, alignItems: align };

  if (columns) {
    style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  } else if (min) {
    style.gridTemplateColumns = `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`;
  }

  return (
    <div className={cx("grid", className)} style={style}>
      {children}
    </div>
  );
}
