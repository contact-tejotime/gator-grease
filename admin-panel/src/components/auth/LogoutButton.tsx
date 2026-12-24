"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { send } from "@/lib/send";

export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function logOut() {
    setBusy(true);
    const result = await send("POST", "/auth/logout");
    if (result.ok) {
      // A full page load on purpose: Next.js keeps visited pages in memory,
      // and none of them may stay behind for the next person.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
      return;
    }
    setProblem(result.error.message);
    setBusy(false);
  }

  return (
    <>
      {problem && <Notice tone="error">{problem}</Notice>}
      <Button variant="secondary" disabled={busy} onClick={() => void logOut()}>
        {busy ? "Logging out" : "Log out"}
      </Button>
    </>
  );
}
