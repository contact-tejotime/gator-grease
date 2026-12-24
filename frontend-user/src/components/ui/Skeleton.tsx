/**
 * Placeholder for a page in the office shell or the customer portal while it
 * reads its record. Loading states are not in the design: these are plain
 * blocks, to be replaced when they are designed.
 */
export function PageSkeleton() {
  return (
    <div className="skeleton" role="status">
      <span className="visually-hidden">Loading</span>
      <span className="skeleton__bar" />
      <span className="skeleton__bar skeleton__bar--title" />
      <span className="skeleton__block" />
      <span className="skeleton__block" />
    </div>
  );
}
