import type { ReactNode } from "react";

/** One entry of a diary or of a "what happens next" list. */
export function TimelineItem({ children }: { children: ReactNode }) {
  return (
    <div className="timeline-item">
      <span className="timeline-item__dot" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
