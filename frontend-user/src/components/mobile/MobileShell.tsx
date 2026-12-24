import type { ReactNode } from "react";

/**
 * Frame for the pages people open on a phone: technician portal, quote link,
 * payment link. A page inside it has three parts:
 *
 *   <header className="mobile__header">   dark title area
 *   <main className="mobile__body">       content, scrolls with the page
 *   <footer className="mobile__footer">   main action, sticks to the bottom
 *
 * On a wider screen the column stays phone width, centered.
 */
export function MobileShell({ children }: { children: ReactNode }) {
  return (
    <div className="mobile-backdrop">
      <div className="mobile">{children}</div>
    </div>
  );
}
