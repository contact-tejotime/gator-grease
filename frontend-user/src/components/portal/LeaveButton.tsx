"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";

/** Ends the office's look at a customer's portal. */
export function LeaveButton() {
  const [busy, setBusy] = useState(false);

  async function leave() {
    setBusy(true);
    await send("POST", "/auth/logout");
    // A full page load on purpose: no page of the customer may stay behind.
    window.location.assign(routes.customer.viewAsEnded(true));
  }

  return (
    <Button variant="secondary" disabled={busy} onClick={() => void leave()}>
      {busy ? "Leaving" : "Leave"}
    </Button>
  );
}
