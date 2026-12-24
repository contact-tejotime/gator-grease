"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="portal">
      <main className="page portal__main">
        <h1>Something went wrong</h1>
        <p className="muted">
          Nothing you saved is lost. Try again in a moment.
        </p>
        <div className="row">
          <Button onClick={retry}>Try again</Button>
        </div>
      </main>
    </div>
  );
}
