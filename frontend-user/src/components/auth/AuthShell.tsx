import { Suspense, type ReactNode } from "react";
import { MobileShell } from "@/components/mobile/MobileShell";

/** Frame of the pages before log in: brand on top, the form below. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <MobileShell>
      <header className="mobile__header">
        <div className="brand brand--plain">
          <span className="brand__logo">G</span>
          Gator Grease
        </div>
      </header>
      <main className="mobile__body mobile__body--slim">
        <Suspense
          fallback={
            <div className="skeleton" role="status">
              <span className="visually-hidden">Loading</span>
              <span className="skeleton__bar skeleton__bar--title" />
              <span className="skeleton__block" />
            </div>
          }
        >
          {children}
        </Suspense>
      </main>
    </MobileShell>
  );
}
