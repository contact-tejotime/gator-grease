/**
 * Placeholder for a phone page while it reads its record: the dark title
 * area and two empty cards. Loading states are not in the design.
 */
export function MobileSkeleton() {
  return (
    <>
      <header className="mobile__header">
        <span className="skeleton__bar skeleton__bar--on-dark" />
        <span className="skeleton__bar skeleton__bar--title skeleton__bar--on-dark" />
      </header>
      <main className="mobile__body">
        <div className="skeleton" role="status">
          <span className="visually-hidden">Loading</span>
          <span className="skeleton__block" />
          <span className="skeleton__block" />
        </div>
      </main>
    </>
  );
}
