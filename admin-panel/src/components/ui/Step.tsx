import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

type StepProps = {
  /** done: finished. current: where the job is now. todo: still ahead. */
  state?: "done" | "current" | "todo";
  children: ReactNode;
};

/** One step of a progress strip. Place several inside a "row". */
export function Step({ state = "todo", children }: StepProps) {
  return (
    <span className={cx("step", state !== "todo" && `step--${state}`)}>
      {children}
    </span>
  );
}
