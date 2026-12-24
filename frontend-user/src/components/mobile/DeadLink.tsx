/** What someone sees whose private link is wrong or too old. */
export function DeadLink({ what }: { what: string }) {
  return (
    <>
      <header className="mobile__header">
        <span className="muted">Gator Grease</span>
        <h1>This link does not work anymore</h1>
      </header>
      <main className="mobile__body">
        <p>
          Ask us for a new link to {what}. If you copied the link, check that
          the whole address came along.
        </p>
      </main>
    </>
  );
}
