"use client";

import { useEffect } from "react";
import { MobileShell } from "@/components/mobile/MobileShell";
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
    <MobileShell>
      <main className="mobile__body mobile__body--slim">
        <h1>Something went wrong</h1>
        <p className="muted">
          Nothing you saved is lost. Check your signal and try again.
        </p>
        <Button block onClick={retry}>
          Try again
        </Button>
      </main>
    </MobileShell>
  );
}
