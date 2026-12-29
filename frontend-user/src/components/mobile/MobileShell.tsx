import type { ReactNode } from "react";

/**
 * Frame for the technician portal, the account and the links customers get.
 * Drawn for a phone first. A page inside it has three parts:
 *
 *   <header className="mobile__header">   dark title area
 *   <main className="mobile__body">       content, scrolls with the page
 *   <footer className="mobile__footer">   main action, sticks to the bottom
 *
 * From 720px (tablets) the dark header fills the screen and the content is a
 * centered column. Its width is set on the body, and the header and footer
 * right next to it follow:
 *
 *   mobile__body          720px, for forms and documents
 *   mobile__body--wide    1180px, for pages with .columns
 *   mobile__body--slim    440px, for log in
 *
 * From 1100px (computers) the footer is no longer a bar: it follows the body.
 */
export function MobileShell({ children }: { children: ReactNode }) {
  return (
    <div className="mobile-backdrop">
      <div className="mobile">{children}</div>
    </div>
  );
}
