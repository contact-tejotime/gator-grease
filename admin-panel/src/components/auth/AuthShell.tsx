import { Suspense, type ReactNode } from "react";

/** Frame of the pages before log in: brand on top, one card below. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <header className="portal__header">
        <div className="brand">
          <span className="brand__logo">G</span>
          Gator Grease office
        </div>
      </header>
      <main className="auth__main">
        <div className="card stack">
          <Suspense
            fallback={
              <div className="skeleton" role="status">
                <span className="visually-hidden">Loading</span>
                <span className="skeleton__bar skeleton__bar--title" />
                <span className="skeleton__bar" />
              </div>
            }
          >
            {children}
          </Suspense>
        </div>
      </main>
    </div>
  );
}
