"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { send } from "@/lib/send";

/**
 * "View portal": the customer's portal in a new tab, read only. The tab opens
 * at the click, so the browser does not block it, and gets the address after.
 */
export function ViewPortal({ customerId }: { customerId: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function open() {
    setBusy(true);
    setProblem(null);
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    const result = await send<{ url: string }>(
      "POST",
      `/customers/${customerId}/view-as`,
    );
    setBusy(false);
    if (!result.ok) {
      tab?.close();
      setProblem(result.error.message);
      return;
    }
    if (tab) tab.location.href = result.data.url;
    else window.location.assign(result.data.url);
  }

  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={() => void open()}>
        View portal
      </Button>
      {problem && <Notice tone="error">{problem}</Notice>}
    </>
  );
}
